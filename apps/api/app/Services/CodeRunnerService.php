<?php

namespace App\Services;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;
use InvalidArgumentException;

class CodeRunnerService
{
    /**
     * Evaluate source code against a collection of TestCase models inside isolated Docker containers.
     *
     * @param  Collection<int, \App\Models\TestCase>  $testCases
     * @return array{
     *     status: string,
     *     score: int,
     *     max_score: int,
     *     execution_time_ms: int,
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

            // 1. Compile step (for compiled languages like C++)
            if ($config['compile_cmd'] !== null) {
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

                if (!$compileResult->successful()) {
                    return [
                        'status' => 'compilation_error',
                        'score' => 0,
                        'max_score' => $maxScore,
                        'execution_time_ms' => 0,
                        'compiler_output' => trim($compileResult->errorOutput() ?: $compileResult->output()),
                        'results' => [],
                    ];
                }
            }

            // 2. Run against every test case
            $timeoutSeconds = number_format(max($timeLimitMs, 100) / 1000, 2, '.', '');
            $hostTimeout = (int) ceil($timeLimitMs / 1000) + 10;

            $totalScore = 0;
            $maxExecutionMs = 0;
            $overallStatus = 'accepted';
            $results = [];

            foreach ($testCases as $index => $tc) {
                $startedAt = microtime(true);

                $runResult = Process::timeout($hostTimeout)
                    ->input($tc->input_data)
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
                $maxExecutionMs = max($maxExecutionMs, $elapsedMs);

                $exitCode = $runResult->exitCode();
                $actualOutput = $this->normalizeOutput($runResult->output());
                $expectedOutput = $this->normalizeOutput($tc->expected_output);

                if ($exitCode === 124) {
                    $testStatus = 'time_limit_exceeded';
                } elseif ($exitCode !== 0) {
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
                    'execution_time_ms' => $elapsedMs,
                ];

                // Expose input/output details only for public test cases
                if (!$tc->is_hidden) {
                    $entry['input_data'] = $tc->input_data;
                    $entry['expected_output'] = $expectedOutput;
                    $entry['actual_output'] = $actualOutput;
                    if ($testStatus === 'runtime_error') {
                        $entry['error_output'] = trim($runResult->errorOutput());
                    }
                }

                $results[] = $entry;
            }

            return [
                'status' => $overallStatus,
                'score' => $totalScore,
                'max_score' => $maxScore,
                'execution_time_ms' => $maxExecutionMs,
                'compiler_output' => null,
                'results' => $results,
            ];
        } finally {
            File::deleteDirectory($workDir);
        }
    }

    /**
     * @return array{image: string, filename: string, compile_cmd: ?array<int, string>, run_cmd: array<int, string>}
     */
    private function getLanguageConfig(string $language): array
    {
        return match ($language) {
            'cpp' => [
                'image' => 'gcc:14',
                'filename' => 'main.cpp',
                'compile_cmd' => ['g++', '-O2', '-std=c++17', 'main.cpp', '-o', 'main'],
                'run_cmd' => ['./main'],
            ],
            // pentru cand voi adauga si python ca limbaj permis pentru probleme:
            // 'python' => [
            //     'image' => 'python:3.12-alpine',
            //     'filename' => 'main.py',
            //     'compile_cmd' => null,
            //     'run_cmd' => ['python3', 'main.py'],
            // ],
            default => throw new InvalidArgumentException("Limbaj nesuportat: {$language}"),
        };
    }

    private function normalizeOutput(string $output): string
    {
        $normalized = str_replace("\r\n", "\n", $output);

        return rtrim($normalized);
    }
}