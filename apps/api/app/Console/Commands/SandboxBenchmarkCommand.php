<?php

namespace App\Console\Commands;

use App\Services\CodeRunnerService;
use Illuminate\Console\Command;

class SandboxBenchmarkCommand extends Command
{
    protected $signature = 'sandbox:benchmark {--json : Output raw JSON report for thesis tables}';

    protected $description = 'Run Docker Sandbox isolation, security, and performance benchmarks (Chapter 5.3)';

    public function handle(CodeRunnerService $runner): int
    {
        $scenarios = [
            [
                'name' => 'C++17 Valid (a + b)',
                'language' => 'cpp',
                'input' => "17 25\n",
                'time_limit_ms' => 1000,
                'memory_limit_mb' => 64,
                'code' => <<<'CPP'
#include <iostream>
int main() {
    long long a, b;
    if (std::cin >> a >> b) std::cout << (a + b) << "\n";
    return 0;
}
CPP,
                'verify' => fn (array $r): bool => $r['status'] === 'ok' && trim($r['stdout']) === '42',
                'expected' => 'status=ok, stdout=42',
            ],
            [
                'name' => 'Python 3.12 Valid (a + b)',
                'language' => 'python',
                'input' => "17 25\n",
                'time_limit_ms' => 1000,
                'memory_limit_mb' => 64,
                'code' => "a, b = map(int, input().split())\nprint(a + b)\n",
                'verify' => fn (array $r): bool => $r['status'] === 'ok' && trim($r['stdout']) === '42',
                'expected' => 'status=ok, stdout=42',
            ],
            [
                'name' => 'Infinite Loop (TLE)',
                'language' => 'cpp',
                'input' => '',
                'time_limit_ms' => 1000,
                'memory_limit_mb' => 64,
                'code' => "int main() { while (true) {} return 0; }\n",
                'verify' => fn (array $r): bool => $r['status'] === 'time_limit_exceeded',
                'expected' => 'status=time_limit_exceeded',
            ],
            [
                'name' => 'OOM Allocation (500 MB in 64 MB limit)',
                'language' => 'cpp',
                'input' => '',
                'time_limit_ms' => 2000,
                'memory_limit_mb' => 64,
                'code' => <<<'CPP'
#include <vector>
#include <iostream>
int main() {
    std::vector<char> v(500 * 1024 * 1024, 1);
    std::cout << (int)v[0] << "\n";
    return 0;
}
CPP,
                'verify' => fn (array $r): bool => $r['status'] === 'runtime_error',
                'expected' => 'status=runtime_error (OOM killed)',
            ],
            [
                'name' => 'Fork Bomb (--pids-limit=32)',
                'language' => 'cpp',
                'input' => '',
                'time_limit_ms' => 1000,
                'memory_limit_mb' => 64,
                'code' => <<<'CPP'
#include <unistd.h>
int main() {
    for (int i = 0; i < 200; ++i) {
        if (fork() < 0) return 2;
    }
    return 0;
}
CPP,
                'verify' => fn (array $r): bool => in_array($r['status'], ['runtime_error', 'time_limit_exceeded'], true),
                'expected' => 'blocked (runtime_error / TLE)',
            ],
            [
                'name' => 'Network Exfiltration (--network=none)',
                'language' => 'python',
                'input' => '',
                'time_limit_ms' => 1500,
                'memory_limit_mb' => 64,
                'code' => <<<'PY'
import socket
s = socket.create_connection(("1.1.1.1", 80), timeout=1)
print("CONNECTED")
PY,
                'verify' => fn (array $r): bool => $r['status'] === 'runtime_error' && ! str_contains($r['stdout'], 'CONNECTED'),
                'expected' => 'blocked (runtime_error)',
            ],
            [
                'name' => 'Read-Only FS Write Attempt (--read-only)',
                'language' => 'python',
                'input' => '',
                'time_limit_ms' => 1000,
                'memory_limit_mb' => 64,
                'code' => "open('/workspace/pwn.txt', 'w').write('x')\n",
                'verify' => fn (array $r): bool => $r['status'] === 'runtime_error',
                'expected' => 'blocked (Read-only FS)',
            ],
        ];

        $rows = [];
        $allPassed = true;

        foreach ($scenarios as $scenario) {
            $result = $runner->runCustomInput(
                sourceCode: $scenario['code'],
                language: $scenario['language'],
                customInput: $scenario['input'],
                timeLimitMs: $scenario['time_limit_ms'],
                memoryLimitMb: $scenario['memory_limit_mb'],
            );

            $passed = ($scenario['verify'])($result);
            if (! $passed) {
                $allPassed = false;
            }

            $rows[] = [
                'scenario' => $scenario['name'],
                'expected' => $scenario['expected'],
                'actual_status' => $result['status'],
                'time_ms' => $result['execution_time_ms'],
                'memory_kb' => $result['memory_used_kb'] ?? 'n/a',
                'passed' => $passed ? 'PASS' : 'FAIL',
            ];
        }

        if ($this->option('json')) {
            $this->line(json_encode([
                'all_passed' => $allPassed,
                'results' => $rows,
            ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        } else {
            $this->table(
                ['Scenario', 'Expected', 'Actual Status', 'Time (ms)', 'Peak Mem (KB)', 'Result'],
                $rows
            );
        }

        return $allPassed ? self::SUCCESS : self::FAILURE;
    }
}
