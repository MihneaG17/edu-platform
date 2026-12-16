<?php

namespace App\Services;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;
use InvalidArgumentException;

class CodeRunnerService
{
    private const MAX_OUTPUT_BYTES = 65536;

    /**
     * Evaluate source code against a collection of TestCase models inside isolated Docker containers.
     *
     * @param  Collection<int, \App\Models\TestCase>  $testCases
     * @return array{
     *     status: string,
     *     score: int,
     *     max_score: int,
     *     execution_time_ms: int,
     *     memory_used_kb: ?int,
     *     compiler_output: ?string,
     *     results: array<int, array<string, mixed>>
     * }
     */
    public function evaluate(
        string $sourceCode,
        string $language,
        Collection $testCases,
        int $timeLimitMs = 1000,
        int $memoryLimitMb = 64
    ): array {
        $config = $this->getLanguageConfig($language);
        $maxScore = (int) $testCases->sum('points_weight');

        $workDir = storage_path('app/sandbox/' . Str::uuid()->toString());
        File::ensureDirectoryExists($workDir);

        try {
            File::put($workDir . DIRECTORY_SEPARATOR . $config['filename'], $sourceCode);

            $compileError = $this->compileIfNeeded($workDir, $config);
            if ($compileError !== null) {
                return [
                    'status' => 'compilation_error',
                    'score' => 0,
                    'max_score' => $maxScore,
                    'execution_time_ms' => 0,
                    'memory_used_kb' => null,
                    'compiler_output' => $compileError,
                    'results' => [],
                ];
            }

            $timeoutSeconds = number_format(max($timeLimitMs, 100) / 1000, 2, '.', '');
            $hostTimeout = (int) ceil($timeLimitMs / 1000) + 10;

            $totalScore = 0;
            $maxExecutionMs = 0;
            $overallStatus = 'accepted';
            $results = [];

            foreach ($testCases as $index => $tc) {
                $exec = $this->executeSingleRun(
                    workDir: $workDir,
                    config: $config,
                    stdin: $tc->input_data,
                    timeoutSeconds: $timeoutSeconds,
                    hostTimeout: $hostTimeout,
                    memoryLimitMb: $memoryLimitMb
                );

                $maxExecutionMs = max($maxExecutionMs, $exec['execution_time_ms']);
                $actualOutput = $this->normalizeOutput($exec['stdout']);
                $expectedOutput = $this->normalizeOutput($tc->expected_output);

                if ($exec['exit_code'] === 124) {
                    $testStatus = 'time_limit_exceeded';
                } elseif ($exec['exit_code'] !== 0) {
                    $testStatus = 'runtime_error';
                } elseif ($actualOutput === $expectedOutput) {
                    $testStatus = 'passed';
                    $totalScore += (int) $tc->points_weight;
                } else {
                    $testStatus = 'wrong_answer';
                }

                if ($testStatus !== 'passed' && $overallStatus === 'accepted') {
                    $overallStatus = $testStatus;
                }

                $entry = [
                    'test_number' => $index + 1,
                    'is_hidden' => (bool) $tc->is_hidden,
                    'status' => $testStatus,
                    'points_earned' => $testStatus === 'passed' ? (int) $tc->points_weight : 0,
                    'points_weight' => (int) $tc->points_weight,
                    'execution_time_ms' => $exec['execution_time_ms'],
                ];

                if (! $tc->is_hidden) {
                    $entry['input_data'] = $tc->input_data;
                    $entry['expected_output'] = $expectedOutput;
                    $entry['actual_output'] = $actualOutput;
                    if ($testStatus === 'runtime_error' && $exec['stderr'] !== '') {
                        $entry['error_output'] = $exec['stderr'];
                    }
                }

                $results[] = $entry;
            }

            return [
                'status' => $overallStatus,
                'score' => $totalScore,
                'max_score' => $maxScore,
                'execution_time_ms' => $maxExecutionMs,
                'memory_used_kb' => null,
                'compiler_output' => null,
                'results' => $results,
            ];
        } finally {
            File::deleteDirectory($workDir);
        }
    }

    /**
     * Quick run against custom user input (does not persist an official submission).
     *
     * @return array{
     *     status: string,
     *     execution_time_ms: int,
     *     compiler_output: ?string,
     *     stdout: string,
     *     stderr: string
     * }
     */
    public function runCustomInput(
        string $sourceCode,
        string $language,
        string $customInput,
        int $timeLimitMs = 1000,
        int $memoryLimitMb = 64
    ): array {
        $config = $this->getLanguageConfig($language);

        $workDir = storage_path('app/sandbox/' . Str::uuid()->toString());
        File::ensureDirectoryExists($workDir);

        try {
            File::put($workDir . DIRECTORY_SEPARATOR . $config['filename'], $sourceCode);

            $compileError = $this->compileIfNeeded($workDir, $config);
            if ($compileError !== null) {
                return [
                    'status' => 'compilation_error',
                    'execution_time_ms' => 0,
                    'compiler_output' => $compileError,
                    'stdout' => '',
                    'stderr' => '',
                ];
            }

            $timeoutSeconds = number_format(max($timeLimitMs, 100) / 1000, 2, '.', '');
            $hostTimeout = (int) ceil($timeLimitMs / 1000) + 10;

            $exec = $this->executeSingleRun(
                workDir: $workDir,
                config: $config,
                stdin: $customInput,
                timeoutSeconds: $timeoutSeconds,
                hostTimeout: $hostTimeout,
                memoryLimitMb: $memoryLimitMb
            );

            $status = match (true) {
                $exec['exit_code'] === 124 => 'time_limit_exceeded',
                $exec['exit_code'] !== 0 => 'runtime_error',
                default => 'ok',
            };

            return [
                'status' => $status,
                'execution_time_ms' => $exec['execution_time_ms'],
                'compiler_output' => null,
                'stdout' => $this->normalizeOutput($exec['stdout']),
                'stderr' => $exec['stderr'],
            ];
        } finally {
            File::deleteDirectory($workDir);
        }
    }

    /**
     * @param  array{image: string, filename: string, compile_cmd: ?array<int, string>, run_cmd: array<int, string>}  $config
     */
    private function compileIfNeeded(string $workDir, array $config): ?string
    {
        if ($config['compile_cmd'] === null) {
            return null;
        }

        $compileResult = Process::timeout(15)->run([
            'docker',
            'run',
            '--rm',
            '--network=none',
            '--memory=256m',
            '--cpus=1',
            '--pids-limit=64',
            '-v',
            "{$workDir}:/workspace",
            '-w',
            '/workspace',
            $config['image'],
            ...$config['compile_cmd'],
        ]);

        if (! $compileResult->successful()) {
            $raw = trim($compileResult->errorOutput() ?: $compileResult->output());

            return $this->capOutput($raw);
        }

        return null;
    }

    /**
     * @param  array{image: string, filename: string, compile_cmd: ?array<int, string>, run_cmd: array<int, string>}  $config
     * @return array{exit_code: int, stdout: string, stderr: string, execution_time_ms: int}
     */
    private function executeSingleRun(
        string $workDir,
        array $config,
        string $stdin,
        string $timeoutSeconds,
        int $hostTimeout,
        int $memoryLimitMb
    ): array {
        $startedAt = microtime(true);

        $runResult = Process::timeout($hostTimeout)
            ->input($stdin)
            ->run([
                'docker',
                'run',
                '--rm',
                '-i',
                '--network=none',
                "--memory={$memoryLimitMb}m",
                "--memory-swap={$memoryLimitMb}m",
                '--cpus=0.5',
                '--pids-limit=32',
                '--read-only',
                '-v',
                "{$workDir}:/workspace:ro",
                '-w',
                '/workspace',
                $config['image'],
                'timeout',
                "{$timeoutSeconds}s",
                ...$config['run_cmd'],
            ]);

        $elapsedMs = (int) round((microtime(true) - $startedAt) * 1000);

        return [
            'exit_code' => (int) ($runResult->exitCode() ?? 1),
            'stdout' => $this->capOutput($runResult->output()),
            'stderr' => $this->capOutput(trim($runResult->errorOutput())),
            'execution_time_ms' => $elapsedMs,
        ];
    }

    /**
     * @return array{image: string, filename: string, compile_cmd: ?array<int, string>, run_cmd: array<int, string>}
     */
    private function getLanguageConfig(string $language): array
    {
        return match ($language) {
            'cpp' => [
                'image' => (string) env('SANDBOX_CPP_IMAGE', 'gcc:14'),
                'filename' => 'main.cpp',
                'compile_cmd' => ['g++', '-O2', '-std=c++17', 'main.cpp', '-o', 'main'],
                'run_cmd' => ['./main'],
            ],
            'python' => [
                'image' => (string) env('SANDBOX_PYTHON_IMAGE', 'python:3.12-slim'),
                'filename' => 'main.py',
                'compile_cmd' => null,
                'run_cmd' => ['python3', '-I', 'main.py'],
            ],
            default => throw new InvalidArgumentException("Limbaj nesuportat: {$language}"),
        };
    }

    private function capOutput(string $output): string
    {
        if (strlen($output) <= self::MAX_OUTPUT_BYTES) {
            return $output;
        }

        return substr($output, 0, self::MAX_OUTPUT_BYTES) . "\n... [output trunchiat la 64 KB]";
    }

    private function normalizeOutput(string $output): string
    {
        $normalized = str_replace("\r\n", "\n", $output);

        return rtrim($normalized);
    }
}
