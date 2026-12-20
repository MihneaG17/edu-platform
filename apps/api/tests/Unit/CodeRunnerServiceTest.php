<?php

namespace Tests\Unit;

use App\Models\TestCase as ProblemTestCase;
use App\Services\CodeRunnerService;
use Illuminate\Support\Facades\Process;
use Tests\TestCase;

class CodeRunnerServiceTest extends TestCase
{
    public function test_build_commands_include_hardened_docker_security_flags(): void
    {
        $runner = new CodeRunnerService();

        $config = [
            'image' => 'gcc:14',
            'filename' => 'main.cpp',
            'compile_cmd' => ['g++', '-O2', '-std=c++17', 'main.cpp', '-o', 'main'],
            'run_cmd' => ['./main'],
        ];

        $compileCmd = $runner->buildCompileCommand('/tmp/sandbox-test', $config);
        $this->assertContains('--network=none', $compileCmd);
        $this->assertContains('--user', $compileCmd);
        $this->assertContains('65534:65534', $compileCmd);
        $this->assertContains('--cap-drop=ALL', $compileCmd);
        $this->assertContains('--security-opt=no-new-privileges', $compileCmd);

        $runCmd = $runner->buildRunCommand('/tmp/sandbox-test', $config, '1.00', 64);
        $this->assertContains('--network=none', $runCmd);
        $this->assertContains('--read-only', $runCmd);
        $this->assertContains('--memory=64m', $runCmd);
        $this->assertContains('--memory-swap=64m', $runCmd);
        $this->assertContains('--pids-limit=32', $runCmd);
        $this->assertContains('--user', $runCmd);
        $this->assertContains('65534:65534', $runCmd);
        $this->assertContains('--cap-drop=ALL', $runCmd);
        $this->assertContains('--security-opt=no-new-privileges', $runCmd);
    }

    public function test_evaluate_parses_memory_used_kb_without_polluting_stderr(): void
    {
        Process::fake([
            '*' => Process::result(
                output: "42\n",
                errorOutput: "\n__SANDBOX_MEM_BYTES__=5242880\n",
                exitCode: 0,
            ),
        ]);

        $runner = new CodeRunnerService();
        $tc = new ProblemTestCase([
            'input_data' => "20 22\n",
            'expected_output' => "42\n",
            'is_hidden' => false,
            'points_weight' => 100,
        ]);

        $result = $runner->evaluate('print(42)', 'python', collect([$tc]));

        $this->assertSame('accepted', $result['status']);
        $this->assertSame(100, $result['score']);
        $this->assertSame(5120, $result['memory_used_kb']);
        $this->assertSame(5120, $result['results'][0]['memory_used_kb']);
    }

    public function test_run_custom_input_preserves_actual_stderr_and_strips_memory_marker(): void
    {
        Process::fake([
            '*' => Process::result(
                output: '',
                errorOutput: "ZeroDivisionError: division by zero\n__SANDBOX_MEM_BYTES__=4194304\n",
                exitCode: 1,
            ),
        ]);

        $runner = new CodeRunnerService();
        $result = $runner->runCustomInput('print(1/0)', 'python', '');

        $this->assertSame('runtime_error', $result['status']);
        $this->assertSame('ZeroDivisionError: division by zero', $result['stderr']);
        $this->assertSame(4096, $result['memory_used_kb']);
    }

    public function test_cors_config_explicitly_defines_allowed_origins(): void
    {
        $cors = config('cors');

        $this->assertIsArray($cors);
        $this->assertContains('api/*', $cors['paths']);
        $this->assertNotEmpty($cors['allowed_origins']);
        $this->assertNotContains('*', $cors['allowed_origins']);
    }
}
