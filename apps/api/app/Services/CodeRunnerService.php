<?php

namespace App\Services;

use Illuminate\Process\Exceptions\ProcessTimedOutException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;
use InvalidArgumentException;

class CodeRunnerService
{
    private const MAX_OUTPUT_BYTES = 65536;
    private const MEMORY_MARKER_PREFIX = '__SANDBOX_MEM_BYTES__=';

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
        @chmod($workDir, 0777);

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
            $maxMemoryKb = null;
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
                if ($exec['memory_used_kb'] !== null) {
                    $maxMemoryKb = $maxMemoryKb === null
                        ? $exec['memory_used_kb']
                        : max($maxMemoryKb, $exec['memory_used_kb']);
                }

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
                    'memory_used_kb' => $exec['memory_used_kb'],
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
                'memory_used_kb' => $maxMemoryKb,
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
     *     memory_used_kb: ?int,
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
        @chmod($workDir, 0777);

        try {
            File::put($workDir . DIRECTORY_SEPARATOR . $config['filename'], $sourceCode);

            $compileError = $this->compileIfNeeded($workDir, $config);
            if ($compileError !== null) {
                return [
                    'status' => 'compilation_error',
                    'execution_time_ms' => 0,
                    'memory_used_kb' => null,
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
                'memory_used_kb' => $exec['memory_used_kb'],
                'compiler_output' => null,
                'stdout' => $this->normalizeOutput($exec['stdout']),
                'stderr' => $exec['stderr'],
            ];
        } finally {
            File::deleteDirectory($workDir);
        }
    }

    /**
     * Build the hardened Docker compile command.
     *
     * @param  array{image: string, filename: string, compile_cmd: ?array<int, string>, run_cmd: array<int, string>}  $config
     * @return array<int, string>
     */
    public function buildCompileCommand(string $workDir, array $config): array
    {
        return [
            'docker',
            'run',
            '--rm',
            '--network=none',
            '--memory=256m',
            '--cpus=1',
            '--pids-limit=64',
            '--user',
            '65534:65534',
            '--cap-drop=ALL',
            '--security-opt=no-new-privileges',
            '-v',
            "{$workDir}:/workspace",
            '-w',
            '/workspace',
            $config['image'],
            ...($config['compile_cmd'] ?? []),
        ];
    }

    /**
     * Build the hardened Docker execution command with cgroup peak memory capture.
     *
     * @param  array{image: string, filename: string, compile_cmd: ?array<int, string>, run_cmd: array<int, string>}  $config
     * @return array<int, string>
     */
    public function buildRunCommand(
        string $workDir,
        array $config,
        string $timeoutSeconds,
        int $memoryLimitMb
    ): array {
        $escapedRunCmd = implode(' ', array_map('escapeshellarg', $config['run_cmd']));
        $shellScript = sprintf(
            'timeout %ss %s; code=$?; mem=$(cat /sys/fs/cgroup/memory.peak 2>/dev/null || cat /sys/fs/cgroup/memory/memory.max_usage_in_bytes 2>/dev/null || echo 0); printf "\n%s%%s\n" "$mem" >&2; exit $code',
            $timeoutSeconds,
            $escapedRunCmd,
            self::MEMORY_MARKER_PREFIX
        );

        return [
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
            '--user',
            '65534:65534',
            '--cap-drop=ALL',
            '--security-opt=no-new-privileges',
            '-v',
            "{$workDir}:/workspace:ro",
            '-w',
            '/workspace',
            $config['image'],
            'sh',
            '-c',
            $shellScript,
        ];
    }

    /**
     * @param  array{image: string, filename: string, compile_cmd: ?array<int, string>, run_cmd: array<int, string>}  $config
     */
    private function compileIfNeeded(string $workDir, array $config): ?string
    {
        if ($config['compile_cmd'] === null) {
            return null;
        }

        try {
            $compileResult = Process::timeout(15)->run($this->buildCompileCommand($workDir, $config));
        } catch (ProcessTimedOutException) {
            return 'Eroare: compilarea a depășit limita de timp (15s).';
        }

        if (! $compileResult->successful()) {
            $raw = trim($compileResult->errorOutput() ?: $compileResult->output());

            return $this->capOutput($raw);
        }

        return null;
    }

    /**
     * @param  array{image: string, filename: string, compile_cmd: ?array<int, string>, run_cmd: array<int, string>}  $config
     * @return array{exit_code: int, stdout: string, stderr: string, execution_time_ms: int, memory_used_kb: ?int}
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

        try {
            $runResult = Process::timeout($hostTimeout)
                ->input($stdin)
                ->run($this->buildRunCommand($workDir, $config, $timeoutSeconds, $memoryLimitMb));
        } catch (ProcessTimedOutException) {
            $elapsedMs = (int) round((microtime(true) - $startedAt) * 1000);

            return [
                'exit_code' => 124,
                'stdout' => '',
                'stderr' => 'Limita de timp a fost depășită (host timeout).',
                'execution_time_ms' => $elapsedMs,
                'memory_used_kb' => null,
            ];
        }

        $elapsedMs = (int) round((microtime(true) - $startedAt) * 1000);
        [$cleanStderr, $memoryUsedKb] = $this->extractMemoryMetric($runResult->errorOutput());

        return [
            'exit_code' => (int) ($runResult->exitCode() ?? 1),
            'stdout' => $this->capOutput($runResult->output()),
            'stderr' => $this->capOutput(trim($cleanStderr)),
            'execution_time_ms' => $elapsedMs,
            'memory_used_kb' => $memoryUsedKb,
        ];
    }

    /**
     * Extract cgroup peak memory marker from stderr and return [cleanStderr, memoryUsedKb].
     *
     * @return array{0: string, 1: ?int}
     */
    private function extractMemoryMetric(string $rawStderr): array
    {
        $pattern = '/\r?\n?' . preg_quote(self::MEMORY_MARKER_PREFIX, '/') . '(\d+)\s*$/';
        if (preg_match($pattern, $rawStderr, $matches) === 1) {
            $bytes = (int) $matches[1];
            $cleanStderr = preg_replace($pattern, '', $rawStderr) ?? $rawStderr;
            $kb = $bytes > 0 ? (int) round($bytes / 1024) : null;

            return [$cleanStderr, $kb];
        }

        return [$rawStderr, null];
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
