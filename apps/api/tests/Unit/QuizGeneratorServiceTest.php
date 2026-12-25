<?php

namespace Tests\Unit;

use App\Models\AiSessionAnalysis;
use App\Models\Classroom;
use App\Models\DailyQuiz;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\QuizQuestion;
use App\Models\Submission;
use App\Services\CodeRunnerService;
use App\Services\QuizGeneratorService;
use App\Support\WeaknessTaxonomy;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Client\Request as HttpClientRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Mockery;
use Tests\TestCase;

class QuizGeneratorServiceTest extends TestCase
{
    private QuizGeneratorService $service;
    private string $teacherId;
    private string $studentId;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('ai.provider', 'gemini');
        config()->set('ai.gemini.api_key', 'fake-gemini-key');
        config()->set('ai.gemini.model', 'gemini-3.5-flash-lite');
        config()->set('ai.openai.api_key', 'fake-openai-key');
        config()->set('ai.openai.model', 'gpt-4o-mini');

        $this->service = new QuizGeneratorService();

        $this->createSchema();
        $this->seedUsers();
    }

    public function test_weakness_taxonomy_formats_known_and_custom_tags(): void
    {
        $this->assertSame('Condiții limită (edge cases)', WeaknessTaxonomy::label('conditii_limita'));
        $this->assertSame('Bucle și condiții de oprire', WeaknessTaxonomy::label('bucle_infinite'));
        $this->assertSame('Backtracking arbori', WeaknessTaxonomy::label('Backtracking-Arbori'));

        $formatted = WeaknessTaxonomy::formatList(['conditii_limita', 'CONDITII_LIMITA', 'recursivitate']);
        $this->assertCount(2, $formatted);
        $this->assertSame('conditii_limita', $formatted[0]['tag']);
        $this->assertSame('Recursivitate', $formatted[1]['label']);
    }

    public function test_creates_daily_quiz_from_recent_ai_weaknesses_and_respects_preferred_language(): void
    {
        $student = Profile::findOrFail($this->studentId);
        $student->preferred_language = 'python';
        $student->save();

        $problem = Problem::create([
            'name' => 'Suma cifrelor',
            'description' => 'Enunț',
            'difficulty' => 'easy',
            'concept_tags' => ['bucle'],
        ]);

        // Recent submission 1 (2 days ago): conditii_limita, bucle_infinite
        $sub1 = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $student->id,
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDays(2),
        ]);
        AiSessionAnalysis::create([
            'submission_id' => $sub1->id,
            'status' => 'completed',
            'teacher_summary' => 'Rezumat 1',
            'weaknesses' => ['conditii_limita', 'bucle_infinite'],
        ]);

        // Recent submission 2 (1 day ago): conditii_limita repeated -> should rank #1
        $sub2 = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $student->id,
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDay(),
        ]);
        AiSessionAnalysis::create([
            'submission_id' => $sub2->id,
            'status' => 'completed',
            'teacher_summary' => 'Rezumat 2',
            'weaknesses' => ['conditii_limita', 'tipuri_date_overflow'],
        ]);

        // Old submission (25 days ago) -> must be ignored by 14-day lookback window
        $oldSub = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $student->id,
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDays(25),
        ]);
        AiSessionAnalysis::create([
            'submission_id' => $oldSub->id,
            'status' => 'completed',
            'teacher_summary' => 'Rezumat vechi',
            'weaknesses' => ['recursivitate'],
        ]);

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [
                    [
                        'content' => [
                            'parts' => [
                                ['thought' => true, 'text' => 'internal reasoning'],
                                ['text' => json_encode($this->sampleValidQuestionsPayload('python', 'conditii_limita', 'bucle_infinite', 'tipuri_date_overflow'))],
                            ],
                        ],
                    ],
                ],
            ], 200),
        ]);

        $quiz = $this->service->createDailyQuiz($student->fresh(), '2026-12-23');

        $this->assertSame(DailyQuiz::SOURCE_AI_WEAKNESSES, $quiz->source_type);
        $this->assertSame('python', $quiz->coding_language);
        $this->assertSame(['conditii_limita', 'bucle_infinite', 'tipuri_date_overflow'], $quiz->target_weaknesses);
        $this->assertCount(5, $quiz->questions);
        $this->assertSame(0, $quiz->questions[0]->order_index);
        $this->assertSame(4, $quiz->questions[4]->order_index);

        Http::assertSent(function (HttpClientRequest $request): bool {
            $body = json_encode($request->data(), JSON_UNESCAPED_UNICODE);

            return is_string($body)
                && str_contains($body, 'Python 3')
                && str_contains($body, '- conditii_limita (')
                && ! str_contains($body, '- recursivitate (');
        });
    }

    public function test_falls_back_to_classroom_concepts_when_student_has_no_recent_ai_analyses(): void
    {
        $classroom = Classroom::create([
            'teacher_id' => $this->teacherId,
            'name' => 'Clasa a X-a A',
            'invite_code' => 'CLS10A',
        ]);

        DB::table('classroom_students')->insert([
            'classroom_id' => $classroom->id,
            'student_id' => $this->studentId,
            'joined_at' => now(),
        ]);

        Problem::create([
            'classroom_id' => $classroom->id,
            'name' => 'Căutare binară',
            'description' => 'Găsește elementul.',
            'difficulty' => 'medium',
            'concept_tags' => ['cautare_binara', 'complexitate_timp'],
        ]);

        $student = Profile::findOrFail($this->studentId);
        $resolved = $this->service->resolveTargetWeaknesses($student);

        $this->assertSame(DailyQuiz::SOURCE_CLASSROOM_CONCEPTS, $resolved['source_type']);
        $this->assertContains('cautare_binara', $resolved['weaknesses']);
        $this->assertContains('complexitate_timp', $resolved['weaknesses']);
    }

    public function test_falls_back_to_catalog_defaults_for_brand_new_student(): void
    {
        $student = Profile::findOrFail($this->studentId);
        $resolved = $this->service->resolveTargetWeaknesses($student);

        $this->assertSame(DailyQuiz::SOURCE_CATALOG_FALLBACK, $resolved['source_type']);
        $this->assertSame(WeaknessTaxonomy::DEFAULT_FALLBACK_CONCEPTS, $resolved['weaknesses']);
    }

    public function test_retries_once_on_invalid_llm_json_and_succeeds_on_second_attempt(): void
    {
        config()->set('ai.provider', 'openai');

        Http::fake([
            'https://api.openai.com/*' => Http::sequence()
                ->push([
                    'choices' => [
                        ['message' => ['content' => '{"questions": [{"broken": true}]}']],
                    ],
                ], 200)
                ->push([
                    'choices' => [
                        ['message' => ['content' => json_encode($this->sampleValidQuestionsPayload('cpp', 'conditii_limita', 'initializare_variabile', 'logica_algoritmica'))]],
                    ],
                ], 200),
        ]);

        $student = Profile::findOrFail($this->studentId);
        $quiz = $this->service->createDailyQuiz($student, '2026-12-23');

        $this->assertCount(5, $quiz->questions);
        Http::assertSentCount(2);
    }

    public function test_uses_deterministic_fallback_bank_when_llm_fails_all_attempts(): void
    {
        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response(['error' => 'Service Unavailable'], 503),
        ]);

        $student = Profile::findOrFail($this->studentId);
        $quiz = $this->service->createDailyQuiz($student, '2026-12-23');

        $this->assertCount(5, $quiz->questions);
        $this->assertSame('cpp', $quiz->coding_language);
        foreach ($quiz->questions as $question) {
            $this->assertContains($question->question_type, QuizQuestion::VALID_TYPES);
            $this->assertCount(4, $question->options);
            $this->assertGreaterThanOrEqual(0, $question->correct_index);
            $this->assertLessThanOrEqual(3, $question->correct_index);
            $this->assertNotEmpty($question->explanation);
        }
        Http::assertSentCount(2);
    }

    public function test_reason_first_schema_computes_exact_correct_index_server_side(): void
    {
        $payload = $this->sampleReasonFirstPayload(
            correctAnswerQ1: '4',
            explanationQ1: 'x ia valorile 10, 7, 4, 1; fiecare are restul 1 la 3, deci suma este 4.'
        );

        $validated = $this->service->parseAndValidateQuestions(
            json_encode($payload, JSON_UNESCAPED_UNICODE) ?: '{}',
            ['conditii_limita', 'bucle_infinite', 'logica_algoritmica'],
            5
        );

        $this->assertCount(5, $validated);
        $this->assertSame('4', $validated[0]['options'][$validated[0]['correct_index']]);
        $this->assertCount(4, array_unique($validated[0]['options']));
    }

    public function test_rejects_self_contradictory_explanation_and_retries(): void
    {
        $confusedPayload = $this->sampleReasonFirstPayload(
            correctAnswerQ1: '6',
            explanationQ1: 'Suma devine 4? Să recalculăm: total 4. Opțiunea corectă este 4.'
        );
        $cleanPayload = $this->sampleReasonFirstPayload(
            correctAnswerQ1: '4',
            explanationQ1: 'x ia valorile 10, 7, 4, 1; suma resturilor este 1+1+1+1 = 4.'
        );

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::sequence()
                ->push([
                    'candidates' => [[
                        'content' => ['parts' => [['text' => json_encode($confusedPayload, JSON_UNESCAPED_UNICODE)]]],
                    ]],
                ], 200)
                ->push([
                    'candidates' => [[
                        'content' => ['parts' => [['text' => json_encode($cleanPayload, JSON_UNESCAPED_UNICODE)]]],
                    ]],
                ], 200),
        ]);

        $student = Profile::findOrFail($this->studentId);
        $quiz = $this->service->createDailyQuiz($student, '2026-12-24');

        Http::assertSentCount(2);
        $q0 = $quiz->questions[0];
        $this->assertSame('4', $q0->options[$q0->correct_index]);
        $this->assertStringNotContainsString('recalculăm', $q0->explanation);
    }

    public function test_neuro_symbolic_sandbox_verification_catches_wrong_code_trace_and_retries(): void
    {
        $wrongTracePayload = $this->sampleReasonFirstPayload(
            correctAnswerQ1: '6',
            explanationQ1: 'Suma resturilor este 6.'
        );
        $fixedTracePayload = $this->sampleReasonFirstPayload(
            correctAnswerQ1: '4',
            explanationQ1: 'x ia valorile 10, 7, 4, 1; suma resturilor este 4.'
        );

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::sequence()
                ->push([
                    'candidates' => [[
                        'content' => ['parts' => [['text' => json_encode($wrongTracePayload, JSON_UNESCAPED_UNICODE)]]],
                    ]],
                ], 200)
                ->push([
                    'candidates' => [[
                        'content' => ['parts' => [['text' => json_encode($fixedTracePayload, JSON_UNESCAPED_UNICODE)]]],
                    ]],
                ], 200),
        ]);

        $mockRunner = Mockery::mock(CodeRunnerService::class);
        $mockRunner->shouldReceive('runCustomInput')
            ->andReturnUsing(static function (string $sourceCode): array {
                // Q1 snippet actually outputs "4", Q3 snippet outputs "4"
                return [
                    'status' => 'ok',
                    'execution_time_ms' => 12,
                    'memory_used_kb' => 1024,
                    'compiler_output' => null,
                    'stdout' => "4\n",
                    'stderr' => '',
                ];
            });

        $serviceWithSandbox = new QuizGeneratorService($mockRunner);
        $student = Profile::findOrFail($this->studentId);
        $quiz = $serviceWithSandbox->createDailyQuiz($student, '2026-12-24');

        // Attempt 1 failed sandbox check ('6' != '4'); Attempt 2 passed with '4'
        Http::assertSentCount(2);
        $q0 = $quiz->questions[0];
        $this->assertSame('4', $q0->options[$q0->correct_index]);
    }

    public function test_beginner_student_prompt_scopes_to_approached_concepts_and_forbids_unstudied_topics(): void
    {
        $student = Profile::findOrFail($this->studentId);
        $student->grade_level = 'Clasa a IX-a';
        $student->save();

        $problem = Problem::create([
            'name' => 'Suma a două numere',
            'description' => 'Citește a și b, afișează a + b.',
            'difficulty' => 'easy',
            'concept_tags' => ['citire_afisare', 'suma_numere'],
        ]);

        $sub = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $student->id,
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDay(),
        ]);

        AiSessionAnalysis::create([
            'submission_id' => $sub->id,
            'status' => 'completed',
            'teacher_summary' => 'A confundat operatorul cin.',
            'weaknesses' => ['citire_afisare', 'suma_numere', 'sintaxa_cpp'],
        ]);

        $payload = $this->sampleReasonFirstPayload(
            correctAnswerQ1: '4',
            explanationQ1: 'x ia valorile 10, 7, 4, 1; suma resturilor este 4.'
        );

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => json_encode($payload, JSON_UNESCAPED_UNICODE)]]],
                ]],
            ], 200),
        ]);

        $this->service->createDailyQuiz($student->fresh(), '2026-12-25');

        Http::assertSent(function (HttpClientRequest $request): bool {
            $body = json_encode($request->data(), JSON_UNESCAPED_UNICODE);

            return is_string($body)
                && str_contains($body, 'începător')
                && str_contains($body, 'Suma a două numere')
                && str_contains($body, 'SUBIECTE INTERZISE')
                && str_contains($body, 'căutare binară')
                && str_contains($body, 'complexitate asimptotică Big-O');
        });
    }

    public function test_fallback_bank_stays_beginner_safe_and_preserves_truthful_concept_tags(): void
    {
        $student = Profile::findOrFail($this->studentId);
        $problem = Problem::create([
            'name' => 'Suma a două numere',
            'description' => 'Citește a și b.',
            'difficulty' => 'easy',
            'concept_tags' => ['suma_numere', 'citire_afisare'],
        ]);
        $sub = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $student->id,
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDay(),
        ]);
        AiSessionAnalysis::create([
            'submission_id' => $sub->id,
            'status' => 'completed',
            'teacher_summary' => 'Rezumat',
            'weaknesses' => ['suma_numere', 'citire_afisare'],
        ]);

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response(['error' => 'Unavailable'], 503),
        ]);

        $quiz = $this->service->createDailyQuiz($student->fresh(), '2026-12-25');

        $this->assertCount(5, $quiz->questions);
        // Matching weakness (`citire_afisare`) is prioritized first
        $this->assertSame('citire_afisare', $quiz->questions[0]->concept_tag);

        foreach ($quiz->questions as $q) {
            // Never includes advanced unstudied binary search / Big-O in beginner fallback
            $this->assertStringNotContainsStringIgnoringCase('căutării binare', $q->question_text);
            $this->assertStringNotContainsStringIgnoringCase('O(log N)', implode(' ', $q->options));
            // Never blindly overwrites unrelated questions with 'suma_numere'
            $this->assertNotSame('suma_numere', $q->concept_tag);
        }
    }

    public function test_windows_docker_pipe_unavailable_skips_sandbox_without_discarding_llm_quiz(): void
    {
        $payload = $this->sampleReasonFirstPayload(
            correctAnswerQ1: '4',
            explanationQ1: 'x ia valorile 10, 7, 4, 1; suma resturilor este 4.'
        );

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => json_encode($payload, JSON_UNESCAPED_UNICODE)]]],
                ]],
            ], 200),
        ]);

        $mockRunner = Mockery::mock(CodeRunnerService::class);
        $mockRunner->shouldReceive('runCustomInput')->once()->andReturn([
            'status' => 'compilation_error',
            'execution_time_ms' => 0,
            'memory_used_kb' => null,
            'compiler_output' => 'failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine',
            'stdout' => '',
            'stderr' => '',
        ]);

        $serviceWithMock = new QuizGeneratorService($mockRunner);
        $student = Profile::findOrFail($this->studentId);
        $quiz = $serviceWithMock->createDailyQuiz($student, '2026-12-25');

        // Must NOT retry or fall back to local bank — preserves the LLM quiz!
        Http::assertSentCount(1);
        $this->assertSame('4', $quiz->questions[0]->options[$quiz->questions[0]->correct_index]);
    }

    public function test_prepare_runnable_snippet_adds_missing_cpp_headers_and_wraps_main(): void
    {
        $mainWithoutHeaders = "int main() {\n    cout << 42;\n    return 0;\n}";
        $prepared1 = $this->service->prepareRunnableSnippet($mainWithoutHeaders, 'cpp');
        $this->assertStringContainsString('#include <iostream>', $prepared1);
        $this->assertStringContainsString('using namespace std;', $prepared1);
        $this->assertStringContainsString('int main()', $prepared1);

        $bareWithInclude = "#include <iostream>\nint a = 3;\ncout << a + 1;";
        $prepared2 = $this->service->prepareRunnableSnippet($bareWithInclude, 'cpp');
        // `#include` must stay outside `int main()`
        $this->assertLessThan(strpos($prepared2, 'int main()'), strpos($prepared2, '#include <iostream>'));
    }

    /**
     * @return array{questions: array<int, array<string, mixed>>}
     */
    private function sampleReasonFirstPayload(string $correctAnswerQ1, string $explanationQ1): array
    {
        $distractorsQ1 = $correctAnswerQ1 === '4' ? ['6', '5', '7'] : ['4', '5', '7'];

        return [
            'questions' => [
                [
                    'concept_tag' => 'conditii_limita',
                    'question_type' => 'code_trace',
                    'question_text' => "Care va fi valoarea afișată pentru variabila 'suma' după executarea acestui cod?",
                    'code_snippet' => "#include <iostream>\nusing namespace std;\nint main() {\n    int suma = 0, x = 10;\n    while (x > 0) {\n        suma += x % 3;\n        x -= 3;\n    }\n    cout << suma;\n    return 0;\n}",
                    'step_by_step_trace' => 'x=10 (+1), x=7 (+1), x=4 (+1), x=1 (+1) => suma=4',
                    'correct_answer' => $correctAnswerQ1,
                    'distractors' => $distractorsQ1,
                    'explanation' => $explanationQ1,
                ],
                [
                    'concept_tag' => 'bucle_infinite',
                    'question_type' => 'find_bug',
                    'question_text' => 'De ce bucla nu se oprește?',
                    'code_snippet' => "int x = 5;\nwhile (x > 0) cout << x;",
                    'step_by_step_trace' => 'x nu se modifică niciodată',
                    'correct_answer' => 'x nu este decrementat',
                    'distractors' => ['Condiția este greșită', 'Lipsește return', 'Eroare de sintaxă'],
                    'explanation' => 'Variabila x rămâne mereu 5, deci condiția x > 0 rămâne adevărată.',
                ],
                [
                    'concept_tag' => 'logica_algoritmica',
                    'question_type' => 'code_trace',
                    'question_text' => 'Ce afișează următorul cod?',
                    'code_snippet' => "cout << 9 / 2;",
                    'step_by_step_trace' => '9 / 2 întreg = 4',
                    'correct_answer' => '4',
                    'distractors' => ['4.5', '5', '1'],
                    'explanation' => 'Împărțirea întreagă a lui 9 la 2 returnează câtul 4.',
                ],
                [
                    'concept_tag' => 'conditii_limita',
                    'question_type' => 'find_bug',
                    'question_text' => 'Care este eroarea de indexare?',
                    'code_snippet' => "int v[3] = {1,2,3};\nfor (int i = 0; i <= 3; i++) cout << v[i];",
                    'step_by_step_trace' => 'v[3] este în afara limitelor',
                    'correct_answer' => 'Condiția i <= 3 accesează v[3] în afara vectorului',
                    'distractors' => ['i trebuie să înceapă de la 1', 'v are dimensiune greșită', 'Lipsește endl'],
                    'explanation' => 'Indecșii valizi ai unui vector de 3 elemente sunt 0, 1 și 2.',
                ],
                [
                    'concept_tag' => 'logica_algoritmica',
                    'question_type' => 'multiple_choice',
                    'question_text' => 'Ce caz limită trebuie verificat la calculul maximului?',
                    'code_snippet' => null,
                    'step_by_step_trace' => 'Numerele negative comparate cu 0',
                    'correct_answer' => 'Vector cu toate elementele negative',
                    'distractors' => ['Vector cu elemente pare', 'Vector sortat crescător', 'Vector cu lungime pară'],
                    'explanation' => 'Dacă maxim este inițializat cu 0, rezultatul va fi greșit pentru numere negative.',
                ],
            ],
        ];
    }

    /**
     * @return array{questions: array<int, array<string, mixed>>}
     */
    private function sampleValidQuestionsPayload(string $lang, string $tag1, string $tag2, string $tag3): array
    {
        $snippet1 = $lang === 'python'
            ? "for i in range(3):\n    print(i, end='')"
            : "for (int i = 0; i < 3; i++) cout << i;";
        $snippet2 = $lang === 'python'
            ? "x = 5\nwhile x > 0:\n    print(x)"
            : "int x = 5;\nwhile (x > 0) cout << x;";

        return [
            'questions' => [
                [
                    'concept_tag' => $tag1,
                    'question_type' => 'code_trace',
                    'question_text' => 'Ce afișează fragmentul de cod?',
                    'code_snippet' => $snippet1,
                    'options' => ['012', '123', '0123', 'Nimic'],
                    'correct_index' => 0,
                    'explanation' => 'Indicele i ia valorile 0, 1 și 2.',
                ],
                [
                    'concept_tag' => $tag2,
                    'question_type' => 'find_bug',
                    'question_text' => 'De ce bucla nu se oprește?',
                    'code_snippet' => $snippet2,
                    'options' => ['x nu este decrementat', 'Condiția este greșită', 'Lipsește return', 'Eroare de sintaxă'],
                    'correct_index' => 0,
                    'explanation' => 'Variabila x rămâne mereu 5, deci condiția x > 0 nu devine falsă.',
                ],
                [
                    'concept_tag' => $tag3,
                    'question_type' => 'code_trace',
                    'question_text' => 'Care este rezultatul operației de împărțire întreagă pentru 9 și 2?',
                    'code_snippet' => $lang === 'python' ? "print(9 // 2)" : "cout << 9 / 2;",
                    'options' => ['4.5', '4', '5', '1'],
                    'correct_index' => 1,
                    'explanation' => 'Împărțirea întreagă a lui 9 la 2 dă câtul 4.',
                ],
                [
                    'concept_tag' => $tag1,
                    'question_type' => 'find_bug',
                    'question_text' => 'Ce se întâmplă dacă citim n = 0 înainte de accesarea primului element?',
                    'code_snippet' => $lang === 'python' ? "v = []\nprint(v[0])" : "vector<int> v;\ncout << v[0];",
                    'options' => ['Afișează 0', 'Afișează -1', 'Eroare de acces în afara limitelor', 'Se oprește normal'],
                    'correct_index' => 2,
                    'explanation' => 'Accesarea indexului 0 pe o colecție goală produce eroare la execuție.',
                ],
                [
                    'concept_tag' => $tag2,
                    'question_type' => 'multiple_choice',
                    'question_text' => 'Care caz limită trebuie verificat primul într-o funcție care caută minimul într-un șir?',
                    'code_snippet' => null,
                    'options' => ['Șirul are un singur element sau doar valori negative', 'Șirul are lungime pară', 'Elementele sunt ordonate', 'Toate sunt pozitive'],
                    'correct_index' => 0,
                    'explanation' => 'Inițializarea cu 0 eșuează pe numere negative, iar șirul cu un element testează limitele buclei.',
                ],
            ],
        ];
    }

    private function createSchema(): void
    {
        Schema::dropIfExists('quiz_questions');
        Schema::dropIfExists('daily_quizzes');
        Schema::dropIfExists('ai_session_analyses');
        Schema::dropIfExists('submissions');
        Schema::dropIfExists('problems');
        Schema::dropIfExists('classroom_students');
        Schema::dropIfExists('classrooms');
        Schema::dropIfExists('profiles');

        Schema::create('profiles', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('email')->unique();
            $table->string('role')->default('student');
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('grade_level')->nullable();
            $table->string('preferred_language')->default('cpp');
            $table->integer('xp_points')->default(0);
            $table->integer('current_streak')->default(0);
            $table->date('last_active_date')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('classrooms', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('teacher_id');
            $table->string('name');
            $table->string('invite_code')->unique();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('classroom_students', function (Blueprint $table): void {
            $table->uuid('classroom_id');
            $table->uuid('student_id');
            $table->timestamp('joined_at')->nullable();
            $table->primary(['classroom_id', 'student_id']);
        });

        Schema::create('problems', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('classroom_id')->nullable();
            $table->uuid('lesson_id')->nullable();
            $table->boolean('is_public')->default(false);
            $table->string('name');
            $table->text('description')->default('');
            $table->string('difficulty')->default('easy');
            $table->integer('time_limit_ms')->default(1000);
            $table->integer('memory_limit_mb')->default(64);
            $table->text('concept_tags')->default('{}');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('submissions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('problem_id');
            $table->uuid('student_id');
            $table->text('source_code')->default('');
            $table->string('coding_language')->default('cpp');
            $table->string('status')->default('accepted');
            $table->integer('score')->default(100);
            $table->integer('execution_time_ms')->nullable();
            $table->integer('memory_used_kb')->nullable();
            $table->json('telemetry')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('ai_session_analyses', function (Blueprint $table): void {
            $table->uuid('submission_id')->primary();
            $table->string('status')->default('completed');
            $table->text('teacher_summary')->nullable();
            $table->text('weaknesses')->default('{}');
            $table->string('independence_level')->nullable();
            $table->boolean('self_correction_observed')->default(false);
            $table->string('error_pattern')->nullable();
            $table->text('recommended_focus')->nullable();
            $table->timestamps();
        });

        Schema::create('daily_quizzes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('student_id');
            $table->date('quiz_date');
            $table->string('coding_language')->default('cpp');
            $table->text('target_weaknesses')->default('{}');
            $table->string('source_type')->default('ai_weaknesses');
            $table->integer('score')->default(0);
            $table->integer('total_questions')->default(5);
            $table->integer('xp_awarded')->default(0);
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->unique(['student_id', 'quiz_date']);
        });

        Schema::create('quiz_questions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('quiz_id');
            $table->integer('order_index')->default(0);
            $table->string('concept_tag');
            $table->string('question_type');
            $table->text('question_text');
            $table->text('code_snippet')->nullable();
            $table->json('options');
            $table->integer('correct_index');
            $table->text('explanation');
            $table->integer('student_answer_index')->nullable();
            $table->timestamp('answered_at')->nullable();
        });
    }

    private function seedUsers(): void
    {
        $this->teacherId = (string) Str::uuid();
        $this->studentId = (string) Str::uuid();

        DB::table('profiles')->insert([
            [
                'id' => $this->teacherId,
                'email' => 'prof.quiz@example.com',
                'role' => 'teacher',
                'first_name' => 'Ion',
                'last_name' => 'Profesor',
                'preferred_language' => 'cpp',
                'created_at' => now(),
            ],
            [
                'id' => $this->studentId,
                'email' => 'elev.quiz@example.com',
                'role' => 'student',
                'first_name' => 'Andrei',
                'last_name' => 'Elev',
                'preferred_language' => 'cpp',
                'created_at' => now(),
            ],
        ]);
    }
}
