<?php

namespace App\Services;

use App\Models\AiSessionAnalysis;
use App\Models\Assignment;
use App\Models\CurriculumLesson;
use App\Models\DailyQuiz;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\QuizQuestion;
use App\Models\Submission;
use App\Support\WeaknessTaxonomy;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Throwable;

class QuizGeneratorService
{
    private const MAX_LLM_ATTEMPTS = 2;

    /**
     * Phrases indicating the LLM second-guessed itself mid-explanation.
     *
     * @var array<int, string>
     */
    private const SELF_DOUBT_MARKERS = [
        'sa recalculam',
        'să recalculăm',
        'eroare in optiuni',
        'eroare în opțiuni',
        'nu apare printre optiuni',
        'nu apare printre opțiuni',
        'optiunea corecta lipseste',
        'opțiunea corectă lipsește',
    ];

    /**
     * Advanced CS topics that must NOT appear in quizzes unless the student has
     * explicitly approached them in their problems, classrooms, or weaknesses.
     *
     * @var array<string, string>
     */
    private const ADVANCED_TOPIC_GUARD = [
        'cautare_binara' => 'căutare binară',
        'complexitate_timp' => 'complexitate asimptotică Big-O (O(log N), O(N log N))',
        'sortare' => 'algoritmi de sortare (Bubble/Quick/Merge Sort)',
        'recursivitate' => 'recursivitate',
        'grafuri' => 'grafuri și arbori',
        'programare_dinamica' => 'programare dinamică',
        'pointeri' => 'pointeri și alocare dinamică a memoriei',
        'matrice' => 'matrice (tablouri bidimensionale)',
        'structuri_date' => 'structuri de date avansate (stive, cozi, arbori, map/set)',
    ];

    public function __construct(
        private readonly ?CodeRunnerService $codeRunner = null,
    ) {}

    /**
     * Aggregate a student's active AI-detected weaknesses from the recent lookback window.
     * Compatible with both PostgreSQL and SQLite (PHPUnit).
     *
     * @return array<int, array{tag: string, label: string, occurrences: int, last_seen_at: string|null}>
     */
    public function getActiveWeaknesses(Profile $student, int $limit = 5, ?int $lookbackDays = null): array
    {
        $days = $lookbackDays ?? (int) config('ai.quiz.lookback_days', 14);
        $cutoff = now()->subDays(max(1, $days));

        $analyses = AiSessionAnalysis::query()
            ->where('status', 'completed')
            ->whereHas('submission', function ($query) use ($student, $cutoff): void {
                $query->where('student_id', $student->id)
                    ->where('created_at', '>=', $cutoff);
            })
            ->with('submission:id,created_at')
            ->get(['submission_id', 'weaknesses']);

        /** @var array<string, array{occurrences: int, last_seen_ts: int, last_seen_at: string|null}> $counts */
        $counts = [];

        foreach ($analyses as $analysis) {
            $tags = is_array($analysis->weaknesses) ? $analysis->weaknesses : [];
            $seenAt = $analysis->submission?->created_at;
            $seenTs = $seenAt ? $seenAt->getTimestamp() : 0;
            $seenIso = $seenAt?->toIso8601String();

            foreach ($tags as $rawTag) {
                $tag = WeaknessTaxonomy::normalize((string) $rawTag);
                if ($tag === '') {
                    continue;
                }

                if (! isset($counts[$tag])) {
                    $counts[$tag] = [
                        'occurrences' => 0,
                        'last_seen_ts' => $seenTs,
                        'last_seen_at' => $seenIso,
                    ];
                }

                $counts[$tag]['occurrences']++;
                if ($seenTs > $counts[$tag]['last_seen_ts']) {
                    $counts[$tag]['last_seen_ts'] = $seenTs;
                    $counts[$tag]['last_seen_at'] = $seenIso;
                }
            }
        }

        uasort($counts, static function (array $a, array $b): int {
            if ($a['occurrences'] !== $b['occurrences']) {
                return $b['occurrences'] <=> $a['occurrences'];
            }

            return $b['last_seen_ts'] <=> $a['last_seen_ts'];
        });

        $ranked = [];
        foreach (array_slice($counts, 0, max(1, $limit), true) as $tag => $meta) {
            $ranked[] = [
                'tag' => $tag,
                'label' => WeaknessTaxonomy::label($tag),
                'occurrences' => $meta['occurrences'],
                'last_seen_at' => $meta['last_seen_at'],
            ];
        }

        return $ranked;
    }

    /**
     * 3-level target weakness resolution:
     * 1) `ai_weaknesses`: top 3 weaknesses from `ai_session_analyses` (last 14 days)
     * 2) `classroom_concepts`: concept tags from problems/assignments in enrolled classrooms
     * 3) `catalog_fallback`: public curriculum concepts or default fundamental triad
     *
     * @return array{source_type: string, weaknesses: array<int, string>}
     */
    public function resolveTargetWeaknesses(Profile $student): array
    {
        // Level 1: Recent AI session analyses from web submissions
        $activeWeaknesses = $this->getActiveWeaknesses($student, 3);
        if (count($activeWeaknesses) > 0) {
            return [
                'source_type' => DailyQuiz::SOURCE_AI_WEAKNESSES,
                'weaknesses' => array_column($activeWeaknesses, 'tag'),
            ];
        }

        // Level 2: Classroom problem & assignment concept tags
        $classroomTags = $this->collectClassroomConceptTags($student, 3);
        if (count($classroomTags) > 0) {
            return [
                'source_type' => DailyQuiz::SOURCE_CLASSROOM_CONCEPTS,
                'weaknesses' => $classroomTags,
            ];
        }

        // Level 3: Public catalog lessons or guaranteed default triad
        $catalogTags = $this->collectCatalogFallbackTags(3);

        return [
            'source_type' => DailyQuiz::SOURCE_CATALOG_FALLBACK,
            'weaknesses' => count($catalogTags) > 0
                ? $catalogTags
                : WeaknessTaxonomy::DEFAULT_FALLBACK_CONCEPTS,
        ];
    }

    /**
     * Resolve target weaknesses, generate 5 micro-learning questions (via LLM with retry +
     * deterministic fallback), and persist a DailyQuiz with its QuizQuestions atomically.
     */
    public function createDailyQuiz(Profile $student, ?string $quizDate = null): DailyQuiz
    {
        $date = $quizDate ?? now()->toDateString();
        $language = in_array($student->preferred_language, DailyQuiz::VALID_LANGUAGES, true)
            ? (string) $student->preferred_language
            : 'cpp';

        $target = $this->resolveTargetWeaknesses($student);
        $questionsCount = max(1, (int) config('ai.quiz.questions_count', 5));

        $lessonSnippets = $this->collectRelevantLessonSnippets($target['weaknesses']);
        $studentContext = $this->buildStudentLearningContext($student, $target['weaknesses']);

        $questionsPayload = $this->generateQuestionsPayload(
            targetWeaknesses: $target['weaknesses'],
            codingLanguage: $language,
            questionsCount: $questionsCount,
            lessonSnippets: $lessonSnippets,
            gradeLevel: $student->grade_level,
            studentContext: $studentContext
        );

        /** @var DailyQuiz $quiz */
        $quiz = DB::transaction(function () use (
            $student,
            $date,
            $language,
            $target,
            $questionsPayload
        ): DailyQuiz {
            $quiz = DailyQuiz::create([
                'student_id' => $student->id,
                'quiz_date' => $date,
                'coding_language' => $language,
                'target_weaknesses' => $target['weaknesses'],
                'source_type' => $target['source_type'],
                'score' => 0,
                'total_questions' => count($questionsPayload),
                'xp_awarded' => 0,
                'completed_at' => null,
            ]);

            foreach ($questionsPayload as $index => $item) {
                QuizQuestion::create([
                    'quiz_id' => $quiz->id,
                    'order_index' => $index,
                    'concept_tag' => $item['concept_tag'],
                    'question_type' => $item['question_type'],
                    'question_text' => $item['question_text'],
                    'code_snippet' => $item['code_snippet'],
                    'options' => $item['options'],
                    'correct_index' => $item['correct_index'],
                    'explanation' => $item['explanation'],
                ]);
            }

            return $quiz;
        });

        return $quiz->load('questions');
    }

    /**
     * Generate validated question items via configured LLM (Gemini / OpenAI) with 1 automatic retry
     * and a deterministic local fallback bank if the AI provider is temporarily unavailable.
     *
     * @param  array<int, string>  $targetWeaknesses
     * @param  array<int, array{title: string, excerpt: string}>  $lessonSnippets
     * @param  array{
     *     level: string,
     *     recent_problems: array<int, array{name: string, difficulty: string, concept_tags: array<int, string>}>,
     *     approached_concepts: array<int, string>,
     *     forbidden_topics: array<int, string>
     * }|null  $studentContext
     * @return array<int, array{
     *     concept_tag: string,
     *     question_type: string,
     *     question_text: string,
     *     code_snippet: string|null,
     *     options: array<int, string>,
     *     correct_index: int,
     *     explanation: string
     * }>
     */
    public function generateQuestionsPayload(
        array $targetWeaknesses,
        string $codingLanguage,
        int $questionsCount = 5,
        array $lessonSnippets = [],
        ?string $gradeLevel = null,
        ?array $studentContext = null
    ): array {
        $safeWeaknesses = count($targetWeaknesses) > 0
            ? array_values($targetWeaknesses)
            : WeaknessTaxonomy::DEFAULT_FALLBACK_CONCEPTS;

        $provider = strtolower((string) config('ai.provider', 'gemini'));
        $systemPrompt = $this->buildSystemPrompt($safeWeaknesses, $codingLanguage, $questionsCount);
        $userPrompt = $this->buildUserPrompt(
            $safeWeaknesses,
            $codingLanguage,
            $questionsCount,
            $lessonSnippets,
            $gradeLevel,
            $studentContext
        );

        $lastError = null;
        for ($attempt = 1; $attempt <= self::MAX_LLM_ATTEMPTS; $attempt++) {
            try {
                $attemptUserPrompt = $userPrompt;
                if ($lastError !== null) {
                    $attemptUserPrompt .= "\n\n=== CORECȚIE NECESARĂ (ÎNCERCAREA {$attempt}) ===\n"
                        . "Încercarea anterioară a fost respinsă cu eroarea: {$lastError->getMessage()}\n"
                        . 'Verifică riguros execuția codului pas cu pas în step_by_step_trace și asigură-te că correct_answer coincide 100% cu rezultatul real.';
                }

                $rawJson = match ($provider) {
                    'openai' => $this->callOpenAi($systemPrompt, $attemptUserPrompt),
                    'gemini' => $this->callGemini($systemPrompt, $attemptUserPrompt),
                    default => throw new RuntimeException("Provider AI necunoscut: '{$provider}'."),
                };

                $validated = $this->parseAndValidateQuestions($rawJson, $safeWeaknesses, $questionsCount);
                $this->verifyCodeTraceQuestionsInSandbox($validated, $codingLanguage);

                return $validated;
            } catch (Throwable $e) {
                $lastError = $e;
                Log::warning('Mobile quiz LLM generation attempt failed', [
                    'attempt' => $attempt,
                    'provider' => $provider,
                    'language' => $codingLanguage,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        Log::warning('Falling back to deterministic local micro-learning question bank', [
            'language' => $codingLanguage,
            'target_weaknesses' => $safeWeaknesses,
            'last_error' => $lastError?->getMessage(),
        ]);

        return $this->buildFallbackQuestions($safeWeaknesses, $codingLanguage, $questionsCount);
    }

    /**
     * @return array<int, string>
     */
    private function collectClassroomConceptTags(Profile $student, int $limit): array
    {
        if (! Schema::hasTable('classroom_students') || ! Schema::hasTable('problems')) {
            return [];
        }

        $classroomIds = $student->enrolledClassrooms()->pluck('classrooms.id')->all();
        if (count($classroomIds) === 0) {
            return [];
        }

        $problems = Problem::query()
            ->whereIn('classroom_id', $classroomIds)
            ->orderByDesc('created_at')
            ->limit(30)
            ->get(['id', 'concept_tags']);

        $tagCounts = [];
        foreach ($problems as $problem) {
            foreach ((array) $problem->concept_tags as $rawTag) {
                $norm = WeaknessTaxonomy::normalize((string) $rawTag);
                if ($norm !== '') {
                    $tagCounts[$norm] = ($tagCounts[$norm] ?? 0) + 1;
                }
            }
        }

        // Also include problems referenced in classroom assignments (including public catalog problems)
        if (Schema::hasTable('assignments') && Schema::hasTable('assignment_problems')) {
            $assignments = Assignment::query()
                ->whereIn('classroom_id', $classroomIds)
                ->with('problems:id,concept_tags')
                ->orderByDesc('created_at')
                ->limit(15)
                ->get();

            foreach ($assignments as $assignment) {
                foreach ($assignment->problems as $problem) {
                    foreach ((array) $problem->concept_tags as $rawTag) {
                        $norm = WeaknessTaxonomy::normalize((string) $rawTag);
                        if ($norm !== '') {
                            $tagCounts[$norm] = ($tagCounts[$norm] ?? 0) + 1;
                        }
                    }
                }
            }
        }

        arsort($tagCounts);

        return array_slice(array_keys($tagCounts), 0, max(1, $limit));
    }

    /**
     * @return array<int, string>
     */
    private function collectCatalogFallbackTags(int $limit): array
    {
        if (! Schema::hasTable('curriculum_lessons')) {
            return [];
        }

        $lessons = CurriculumLesson::query()
            ->orderBy('order_index')
            ->limit(10)
            ->get(['concept_tags']);

        $tags = [];
        foreach ($lessons as $lesson) {
            foreach ((array) $lesson->concept_tags as $rawTag) {
                $norm = WeaknessTaxonomy::normalize((string) $rawTag);
                if ($norm !== '' && ! in_array($norm, $tags, true)) {
                    $tags[] = $norm;
                    if (count($tags) >= $limit) {
                        return $tags;
                    }
                }
            }
        }

        return $tags;
    }

    /**
     * Pull short curriculum excerpts matching target weaknesses so questions align with school lessons.
     *
     * @param  array<int, string>  $targetWeaknesses
     * @return array<int, array{title: string, excerpt: string}>
     */
    private function collectRelevantLessonSnippets(array $targetWeaknesses): array
    {
        if (! Schema::hasTable('curriculum_lessons') || count($targetWeaknesses) === 0) {
            return [];
        }

        $targetLookup = array_flip($targetWeaknesses);
        $lessons = CurriculumLesson::query()
            ->orderBy('order_index')
            ->limit(30)
            ->get(['title', 'content_markdown', 'concept_tags']);

        $matched = [];
        foreach ($lessons as $lesson) {
            $lessonTags = array_map(
                static fn ($t): string => WeaknessTaxonomy::normalize((string) $t),
                (array) $lesson->concept_tags
            );

            $overlaps = false;
            foreach ($lessonTags as $lt) {
                if (isset($targetLookup[$lt])) {
                    $overlaps = true;
                    break;
                }
            }

            if ($overlaps) {
                $matched[] = [
                    'title' => (string) $lesson->title,
                    'excerpt' => $this->truncate((string) $lesson->content_markdown, 450),
                ];
                if (count($matched) >= 2) {
                    break;
                }
            }
        }

        return $matched;
    }

    /**
     * @param  array<int, string>  $targetWeaknesses
     */
    private function buildSystemPrompt(array $targetWeaknesses, string $codingLanguage, int $questionsCount): string
    {
        $langLabel = $codingLanguage === 'python' ? 'Python 3' : 'C++17';
        $allowedTags = implode(', ', $targetWeaknesses);

        return <<<TXT
Ești un profesor de informatică și autor de întrebări scurte de micro-learning pentru aplicația mobilă EduCode AI.
Scopul tău este să generezi un quiz rapid (3 minute, fără tastare de cod pe telefon) în limba română, țintind exact lacunele identificate la elev.

Răspunde EXCLUSIV cu un obiect JSON valid (fără markdown, fără text suplimentar) respectând EXACT această ordine a câmpurilor:
{
  "questions": [
    {
      "concept_tag": "unul_din_tagurile_permise",
      "question_type": "code_trace | find_bug | multiple_choice",
      "question_text": "Întrebare clară, scurtă (1–2 propoziții) în limba română.",
      "code_snippet": "Fragment scurt de cod valid {$langLabel} (5–11 linii, indentat curat, FĂRĂ comentarii care dezvăluie răspunsul) sau null pentru multiple_choice pur teoretic",
      "step_by_step_trace": "Simulare internă pas cu pas a execuției (ex: iter1 x=10 suma=1; iter2 x=7 suma=2; ...; stdout final = 4). OBLIGATORIU completată ÎNAINTE de correct_answer!",
      "correct_answer": "Textul EXACT al singurului răspuns corect. Pentru code_trace, scrie STRICT valoarea afișată de program (ex: '4' sau '0 2 4'), fără cuvinte suplimentare.",
      "distractors": ["Varianta greșită 1", "Varianta greșită 2", "Varianta greșită 3"],
      "explanation": "Explicație pedagogică finală, clară și sigură (1–3 propoziții) în limba română, 100% consistentă cu correct_answer (NU include ezitări sau 'să recalculăm')."
    }
  ]
}

REGULI STRICTE:
1. Generează EXACT {$questionsCount} întrebări în array-ul "questions".
2. Distribuția recomandată pentru 5 întrebări: 2 de tip "code_trace" („Ce afișează codul?”), 2 de tip "find_bug" („Pe ce linie este eroarea / ce modificare repară codul?”), 1 de tip "multiple_choice" (concept teoretic / sintaxă / tipuri de date / caz limită — STRICT din conceptele abordate de elev).
3. "concept_tag" trebuie să fie EXCLUSIV din această listă: [{$allowedTags}]. Întrebarea trebuie să testeze REAL conceptul din propriul "concept_tag" (NU pune eticheta unui concept peste o întrebare despre alt subiect!).
4. RESPECTĂ STRICT NIVELUL ELEVULUI: adaptează dificultatea la clasa și problemele deja abordate de elev. NU introduce subiecte avansate neabordate (ex. căutare binară, Big-O, sortări, recursivitate, grafuri, programare dinamică, pointeri) decât dacă apar explicit în lista de concepte abordate/lacune ale elevului!
5. Pentru "code_trace":
   - "code_snippet" este OBLIGATORIU, auto-conținut (FĂRĂ cin/scanf/input() — toate variabilele sunt inițializate direct în cod), complet compilabil/rulabil în {$langLabel} (cu `#include <iostream>` și `using namespace std;` dacă incluzi `int main()`), maxim 12 linii.
   - Simulează fiecare iterație în "step_by_step_trace" ÎNAINTE de a scrie "correct_answer".
   - "correct_answer" trebuie să fie EXACT ieșirea afișată pe stdout de cod (va fi verificat automat prin rulare reală într-un compilator/interpretor!).
6. Pentru "find_bug", "code_snippet" este OBLIGATORIU (maxim 12 linii, cu un singur bug clar și neambiguu).
7. "distractors" trebuie să conțină EXACT 3 variante greșite, scurte, distincte între ele și distincte de "correct_answer" (NU prefixa opțiunile cu A)/B)/C)/D); serverul le va amesteca automat).
8. Nu include niciodată fraze ezitante („să recalculăm”, „eroare”) în "explanation".
TXT;
    }

    /**
     * Build a grounded pedagogical profile from the student's actual submissions,
     * grade level, and approached concepts so the LLM stays strictly within their syllabus.
     *
     * @param  array<int, string>  $targetWeaknesses
     * @return array{
     *     level: string,
     *     recent_problems: array<int, array{name: string, difficulty: string, concept_tags: array<int, string>}>,
     *     approached_concepts: array<int, string>,
     *     forbidden_topics: array<int, string>
     * }
     */
    public function buildStudentLearningContext(Profile $student, array $targetWeaknesses): array
    {
        $approachedSet = [];
        foreach ($targetWeaknesses as $tag) {
            $norm = WeaknessTaxonomy::normalize($tag);
            if ($norm !== '') {
                $approachedSet[$norm] = true;
            }
        }

        $recentProblems = [];
        $hasMedium = false;
        $hasHard = false;

        if (Schema::hasTable('submissions') && Schema::hasTable('problems')) {
            $submissions = Submission::query()
                ->where('student_id', $student->id)
                ->with('problem:id,name,difficulty,concept_tags')
                ->orderByDesc('created_at')
                ->limit(30)
                ->get(['id', 'problem_id']);

            $seenProblemIds = [];
            foreach ($submissions as $sub) {
                $problem = $sub->problem;
                if (! $problem || isset($seenProblemIds[$problem->id])) {
                    continue;
                }
                $seenProblemIds[$problem->id] = true;

                $difficulty = strtolower((string) ($problem->difficulty ?? 'easy'));
                if ($difficulty === 'hard') {
                    $hasHard = true;
                } elseif ($difficulty === 'medium') {
                    $hasMedium = true;
                }

                $problemTags = [];
                foreach ((array) $problem->concept_tags as $rawTag) {
                    $norm = WeaknessTaxonomy::normalize((string) $rawTag);
                    if ($norm !== '') {
                        $approachedSet[$norm] = true;
                        $problemTags[] = $norm;
                    }
                }

                if (count($recentProblems) < 6) {
                    $recentProblems[] = [
                        'name' => (string) $problem->name,
                        'difficulty' => $difficulty,
                        'concept_tags' => $problemTags,
                    ];
                }
            }
        }

        // Also include concepts from enrolled classrooms
        foreach ($this->collectClassroomConceptTags($student, 10) as $ct) {
            $approachedSet[$ct] = true;
        }

        $grade = mb_strtolower(trim((string) ($student->grade_level ?? '')));
        $isAdvancedGrade = str_contains($grade, 'xi') || str_contains($grade, 'xii') || str_contains($grade, 'facultate');
        $isIntermediateGrade = ! $isAdvancedGrade && str_contains($grade, 'x') && ! str_contains($grade, 'ix');

        $level = match (true) {
            $hasHard || $isAdvancedGrade => 'advanced',
            $hasMedium || $isIntermediateGrade => 'intermediate',
            default => 'beginner',
        };

        $forbiddenTopics = [];
        if ($level !== 'advanced') {
            foreach (self::ADVANCED_TOPIC_GUARD as $topicTag => $topicLabel) {
                if (! isset($approachedSet[$topicTag])) {
                    $forbiddenTopics[] = $topicLabel;
                }
            }
        }

        return [
            'level' => $level,
            'recent_problems' => $recentProblems,
            'approached_concepts' => array_keys($approachedSet),
            'forbidden_topics' => $forbiddenTopics,
        ];
    }

    /**
     * @param  array<int, string>  $targetWeaknesses
     * @param  array<int, array{title: string, excerpt: string}>  $lessonSnippets
     * @param  array{
     *     level: string,
     *     recent_problems: array<int, array{name: string, difficulty: string, concept_tags: array<int, string>}>,
     *     approached_concepts: array<int, string>,
     *     forbidden_topics: array<int, string>
     * }|null  $studentContext
     */
    private function buildUserPrompt(
        array $targetWeaknesses,
        string $codingLanguage,
        int $questionsCount,
        array $lessonSnippets,
        ?string $gradeLevel,
        ?array $studentContext = null
    ): string {
        $langLabel = $codingLanguage === 'python' ? 'Python 3' : 'C++17';
        $formattedConcepts = array_map(
            static fn (string $tag): string => "- {$tag} (" . WeaknessTaxonomy::label($tag) . ')',
            $targetWeaknesses
        );

        $levelLabel = match ($studentContext['level'] ?? 'beginner') {
            'advanced' => 'avansat',
            'intermediate' => 'intermediar',
            default => 'începător (nivel de bază / clasa a IX-a)',
        };

        $sections = [
            "Generează {$questionsCount} întrebări de micro-learning în {$langLabel} pentru un elev de nivel {$levelLabel}"
                . ($gradeLevel ? " ({$gradeLevel})" : '') . '.',
            "=== CONCEPTE / LACUNE ȚINTĂ ===\n" . implode("\n", $formattedConcepts),
        ];

        if ($studentContext !== null && count($studentContext['recent_problems']) > 0) {
            $probLines = array_map(
                static fn (array $p): string => "- {$p['name']} [dificultate: {$p['difficulty']}]"
                    . (count($p['concept_tags']) > 0 ? ' — concepte: ' . implode(', ', $p['concept_tags']) : ''),
                $studentContext['recent_problems']
            );
            $sections[] = "=== PROBLEME RECENTE ABORDATE DE ELEV PE WEB ===\n"
                . "Ancorează dificultatea și exemplele de cod la nivelul acestor probleme:\n"
                . implode("\n", $probLines);
        }

        if ($studentContext !== null && count($studentContext['forbidden_topics']) > 0) {
            $sections[] = "=== SUBIECTE INTERZISE (NEABORDATE ÎNCĂ DE ELEV) ===\n"
                . "Elevul NU a studiat încă aceste capitole. NU genera nicio întrebare care implică:\n- "
                . implode("\n- ", $studentContext['forbidden_topics']);
        }

        if (count($lessonSnippets) > 0) {
            $lessonBlocks = array_map(
                static fn (array $l): string => "Lecție: {$l['title']}\n{$l['excerpt']}",
                $lessonSnippets
            );
            $sections[] = "=== CONTEXT DIN PROGRAMA ȘCOLARĂ ===\n" . implode("\n---\n", $lessonBlocks);
        }

        return implode("\n\n", $sections);
    }

    private function callGemini(string $systemPrompt, string $userPrompt): string
    {
        $apiKey = trim((string) config('ai.gemini.api_key'));
        if ($apiKey === '') {
            throw new RuntimeException('GEMINI_API_KEY nu este configurat pentru generarea quiz-ului mobil.');
        }

        $model = (string) config('ai.gemini.model', 'gemini-3.5-flash-lite');
        $baseUrl = rtrim((string) config('ai.gemini.base_url', 'https://generativelanguage.googleapis.com/v1beta'), '/');
        $timeout = (int) config('ai.quiz.timeout_seconds', 45);

        try {
            $response = Http::timeout($timeout)
                ->acceptJson()
                ->post("{$baseUrl}/models/{$model}:generateContent?key={$apiKey}", [
                    'system_instruction' => [
                        'parts' => [['text' => $systemPrompt]],
                    ],
                    'contents' => [
                        [
                            'role' => 'user',
                            'parts' => [['text' => $userPrompt]],
                        ],
                    ],
                    'generationConfig' => [
                        'temperature' => 0.2,
                        'maxOutputTokens' => 4096,
                        'responseMimeType' => 'application/json',
                    ],
                ]);
        } catch (ConnectionException $e) {
            throw new RuntimeException('Eroare de conexiune la Gemini API: ' . $e->getMessage(), 0, $e);
        }

        if (! $response->successful()) {
            throw new RuntimeException("Gemini API a returnat status HTTP {$response->status()}.");
        }

        $parts = data_get($response->json(), 'candidates.0.content.parts');
        $chunks = [];
        if (is_array($parts)) {
            foreach ($parts as $part) {
                if (! is_array($part) || ($part['thought'] ?? false) === true) {
                    continue;
                }
                if (is_string($part['text'] ?? null) && $part['text'] !== '') {
                    $chunks[] = $part['text'];
                }
            }
        }

        $text = trim(implode('', $chunks));
        if ($text === '') {
            throw new RuntimeException('Gemini API nu a returnat un JSON valid pentru quiz.');
        }

        return $text;
    }

    private function callOpenAi(string $systemPrompt, string $userPrompt): string
    {
        $apiKey = trim((string) config('ai.openai.api_key'));
        if ($apiKey === '') {
            throw new RuntimeException('OPENAI_API_KEY nu este configurat pentru generarea quiz-ului mobil.');
        }

        $model = (string) config('ai.openai.model', 'gpt-4o-mini');
        $baseUrl = rtrim((string) config('ai.openai.base_url', 'https://api.openai.com/v1'), '/');
        $timeout = (int) config('ai.quiz.timeout_seconds', 45);

        try {
            $response = Http::timeout($timeout)
                ->withToken($apiKey)
                ->acceptJson()
                ->post("{$baseUrl}/chat/completions", [
                    'model' => $model,
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => $userPrompt],
                    ],
                    'temperature' => 0.2,
                    'max_tokens' => 2600,
                    'response_format' => ['type' => 'json_object'],
                ]);
        } catch (ConnectionException $e) {
            throw new RuntimeException('Eroare de conexiune la OpenAI API: ' . $e->getMessage(), 0, $e);
        }

        if (! $response->successful()) {
            throw new RuntimeException("OpenAI API a returnat status HTTP {$response->status()}.");
        }

        $text = data_get($response->json(), 'choices.0.message.content');
        if (! is_string($text) || trim($text) === '') {
            throw new RuntimeException('OpenAI API nu a returnat un JSON valid pentru quiz.');
        }

        return trim($text);
    }

    /**
     * Strictly validate and normalize the LLM JSON response.
     *
     * @param  array<int, string>  $targetWeaknesses
     * @return array<int, array{
     *     concept_tag: string,
     *     question_type: string,
     *     question_text: string,
     *     code_snippet: string|null,
     *     options: array<int, string>,
     *     correct_index: int,
     *     explanation: string
     * }>
     */
    public function parseAndValidateQuestions(string $rawJson, array $targetWeaknesses, int $expectedCount): array
    {
        $cleaned = preg_replace('/^```(?:json)?\s*|\s*```$/i', '', trim($rawJson));
        $decoded = json_decode((string) $cleaned, true);

        if (! is_array($decoded)) {
            throw new RuntimeException('Răspunsul LLM pentru quiz nu este un JSON valid.');
        }

        $rawQuestions = $decoded['questions'] ?? (array_is_list($decoded) ? $decoded : null);
        if (! is_array($rawQuestions) || count($rawQuestions) < $expectedCount) {
            throw new RuntimeException('Răspunsul LLM nu conține numărul cerut de întrebări.');
        }

        $allowedLookup = array_flip($targetWeaknesses);
        $validated = [];

        foreach ($rawQuestions as $idx => $item) {
            if (count($validated) >= $expectedCount) {
                break;
            }
            if (! is_array($item)) {
                throw new RuntimeException("Întrebarea #{$idx} nu este un obiect valid.");
            }

            $type = strtolower(trim((string) ($item['question_type'] ?? '')));
            if (! in_array($type, QuizQuestion::VALID_TYPES, true)) {
                throw new RuntimeException("Tip invalid de întrebare la #{$idx}: '{$type}'.");
            }

            $questionText = trim((string) ($item['question_text'] ?? ''));
            if ($questionText === '') {
                throw new RuntimeException("Textul întrebării #{$idx} lipsește.");
            }

            $codeSnippet = isset($item['code_snippet']) && is_string($item['code_snippet'])
                ? rtrim($item['code_snippet'])
                : null;
            if ($codeSnippet === '') {
                $codeSnippet = null;
            }
            if (in_array($type, [QuizQuestion::TYPE_CODE_TRACE, QuizQuestion::TYPE_FIND_BUG], true) && $codeSnippet === null) {
                throw new RuntimeException("Întrebarea #{$idx} ({$type}) necesită un code_snippet.");
            }

            [$options, $correctIndex] = $this->extractAndShuffleOptions($item, $idx);

            $explanation = trim((string) ($item['explanation'] ?? ''));
            if ($explanation === '') {
                throw new RuntimeException("Explicația lipsește la întrebarea #{$idx}.");
            }

            $lowerExplanation = mb_strtolower($explanation);
            foreach (self::SELF_DOUBT_MARKERS as $marker) {
                if (str_contains($lowerExplanation, $marker)) {
                    throw new RuntimeException("Explicația întrebării #{$idx} conține o ezitare/contradicție ('{$marker}').");
                }
            }

            $normTag = WeaknessTaxonomy::normalize((string) ($item['concept_tag'] ?? ''));
            $conceptTag = ($normTag !== '' && isset($allowedLookup[$normTag]))
                ? $normTag
                : $targetWeaknesses[$idx % count($targetWeaknesses)];

            $validated[] = [
                'concept_tag' => $conceptTag,
                'question_type' => $type,
                'question_text' => $this->truncate($questionText, 600),
                'code_snippet' => $codeSnippet !== null ? $this->truncate($codeSnippet, 1500) : null,
                'options' => $options,
                'correct_index' => $correctIndex,
                'explanation' => $this->truncate($explanation, 800),
            ];
        }

        if (count($validated) !== $expectedCount) {
            throw new RuntimeException('Nu au putut fi validate toate întrebările din răspunsul LLM.');
        }

        return $validated;
    }

    /**
     * Extract answer options and compute `correct_index` deterministically in PHP.
     * Prefers the reason-first schema (`correct_answer` + `distractors`) and shuffles server-side
     * so the LLM can never miscount an option index. Retains backward compatibility for legacy
     * `options` + `correct_index` payloads.
     *
     * @param  array<string, mixed>  $item
     * @return array{0: array<int, string>, 1: int}
     */
    private function extractAndShuffleOptions(array $item, int $idx): array
    {
        if (array_key_exists('correct_answer', $item) && is_array($item['distractors'] ?? null)) {
            $correctAnswer = $this->cleanOptionText((string) $item['correct_answer']);
            if ($correctAnswer === '') {
                throw new RuntimeException("correct_answer lipsește la întrebarea #{$idx}.");
            }

            $rawDistractors = $item['distractors'];
            if (count($rawDistractors) !== 3) {
                throw new RuntimeException("Întrebarea #{$idx} trebuie să aibă exact 3 distractors.");
            }

            $distractors = [];
            foreach ($rawDistractors as $dist) {
                $clean = $this->cleanOptionText((string) $dist);
                if ($clean === '') {
                    throw new RuntimeException("Întrebarea #{$idx} conține un distractor gol.");
                }
                $distractors[] = $clean;
            }

            $all = array_merge([$correctAnswer], $distractors);
            if (count(array_unique(array_map('mb_strtolower', $all))) < 4) {
                throw new RuntimeException("Întrebarea #{$idx} conține opțiuni duplicate între correct_answer și distractors.");
            }

            // Tag the correct option before shuffling so index computation is 100% exact
            $tagged = [
                ['text' => $correctAnswer, 'is_correct' => true],
                ['text' => $distractors[0], 'is_correct' => false],
                ['text' => $distractors[1], 'is_correct' => false],
                ['text' => $distractors[2], 'is_correct' => false],
            ];
            shuffle($tagged);

            $options = [];
            $correctIndex = 0;
            foreach ($tagged as $pos => $entry) {
                $options[] = $entry['text'];
                if ($entry['is_correct']) {
                    $correctIndex = $pos;
                }
            }

            return [$options, $correctIndex];
        }

        // Legacy fallback (`options` + `correct_index`)
        $rawOptions = $item['options'] ?? null;
        if (! is_array($rawOptions) || count($rawOptions) !== 4) {
            throw new RuntimeException("Întrebarea #{$idx} trebuie să aibă exact 4 opțiuni.");
        }

        $options = [];
        foreach ($rawOptions as $opt) {
            $clean = $this->cleanOptionText((string) $opt);
            if ($clean === '') {
                throw new RuntimeException("Întrebarea #{$idx} conține o opțiune goală.");
            }
            $options[] = $clean;
        }

        if (count(array_unique(array_map('mb_strtolower', $options))) < 4) {
            throw new RuntimeException("Întrebarea #{$idx} conține opțiuni duplicate.");
        }

        $rawCorrectIndex = $item['correct_index'] ?? null;
        if (! is_int($rawCorrectIndex) && ! (is_string($rawCorrectIndex) && ctype_digit($rawCorrectIndex))) {
            throw new RuntimeException("correct_index invalid la întrebarea #{$idx}.");
        }
        $correctIndex = (int) $rawCorrectIndex;
        if ($correctIndex < 0 || $correctIndex > 3) {
            throw new RuntimeException("correct_index în afara intervalului 0..3 la întrebarea #{$idx}.");
        }

        return [$options, $correctIndex];
    }

    /**
     * Neuro-symbolic verification: execute self-contained `code_trace` snippets inside
     * the isolated Docker sandbox (CodeRunnerService) and verify that actual stdout matches
     * the LLM's declared `correct_answer`. Rejects hallucinated traces before saving to DB.
     *
     * @param  array<int, array{
     *     concept_tag: string,
     *     question_type: string,
     *     question_text: string,
     *     code_snippet: string|null,
     *     options: array<int, string>,
     *     correct_index: int,
     *     explanation: string
     * }>  $questions
     */
    private function verifyCodeTraceQuestionsInSandbox(array $questions, string $codingLanguage): void
    {
        if (! (bool) config('ai.quiz.verify_code_trace_in_sandbox', true)) {
            return;
        }

        // Skip live Docker calls during automated PHPUnit runs unless a mock runner is injected
        if (app()->runningUnitTests() && ! ($this->codeRunner instanceof \Mockery\MockInterface)) {
            return;
        }

        $runner = $this->codeRunner ?? app(CodeRunnerService::class);

        foreach ($questions as $idx => $q) {
            if ($q['question_type'] !== QuizQuestion::TYPE_CODE_TRACE) {
                continue;
            }

            $snippet = $q['code_snippet'];
            if ($snippet === null || trim($snippet) === '') {
                continue;
            }

            // Skip interactive snippets that read stdin (cannot verify without concrete input)
            if ($this->snippetReadsStdin($snippet, $codingLanguage)) {
                continue;
            }

            $runnableCode = $this->prepareRunnableSnippet($snippet, $codingLanguage);
            $expectedAnswer = $q['options'][$q['correct_index']] ?? '';

            try {
                $result = $runner->runCustomInput(
                    sourceCode: $runnableCode,
                    language: $codingLanguage,
                    customInput: '',
                    timeLimitMs: 1000,
                    memoryLimitMb: 64
                );
            } catch (Throwable $e) {
                // Infrastructure error (e.g. Docker daemon unavailable) — log and skip without crashing
                Log::warning('Sandbox verification skipped due to runner exception', [
                    'question_index' => $idx,
                    'error' => $e->getMessage(),
                ]);

                return;
            }

            $combinedDiagnostic = strtolower((string) ($result['compiler_output'] ?? '') . ' ' . (string) ($result['stderr'] ?? ''));
            if ($this->isDockerInfrastructureError($combinedDiagnostic)) {
                Log::warning('Sandbox verification skipped because Docker daemon is unavailable', [
                    'question_index' => $idx,
                    'diagnostic' => $this->truncate($combinedDiagnostic, 200),
                ]);

                return;
            }

            if ($result['status'] !== 'ok') {
                $detail = trim((string) ($result['compiler_output'] ?: $result['stderr'] ?: ''));
                $detailSuffix = $detail !== '' ? ' Detalii: ' . $this->truncate($detail, 250) : '';

                throw new RuntimeException(
                    "Codul de la întrebarea code_trace #{$idx} nu a rulat curat în sandbox (status: {$result['status']}).{$detailSuffix}"
                );
            }

            $actualNorm = $this->normalizeTraceOutput((string) ($result['stdout'] ?? ''));
            $expectedNorm = $this->normalizeTraceOutput($expectedAnswer);

            if ($actualNorm !== $expectedNorm) {
                throw new RuntimeException(
                    "Verificarea în sandbox a eșuat la întrebarea code_trace #{$idx}: codul a afișat '{$actualNorm}', dar LLM-ul a declarat '{$expectedNorm}'."
                );
            }
        }
    }

    private function snippetReadsStdin(string $snippet, string $language): bool
    {
        if ($language === 'python') {
            return (bool) preg_match('/\binput\s*\(|sys\.stdin\b/', $snippet);
        }

        return (bool) preg_match('/\bcin\s*>>|\bscanf\s*\(|\bgetline\s*\(\s*(?:std::)?cin/', $snippet);
    }

    private function isDockerInfrastructureError(string $lowerDiagnostic): bool
    {
        $markers = [
            'cannot connect to the docker daemon',
            'failed to connect to the docker api',
            'dockerdesktoplinuxengine',
            'pipe/docker_engine',
            'npipe://',
            'daemon is not running',
            'docker: not found',
            'error during connect',
            'unable to find image',
            'is not recognized as an internal or external command',
        ];

        foreach ($markers as $marker) {
            if (str_contains($lowerDiagnostic, $marker)) {
                return true;
            }
        }

        return false;
    }

    public function prepareRunnableSnippet(string $snippet, string $language): string
    {
        if ($language === 'python') {
            return $snippet;
        }

        $standardHeaders = "#include <iostream>\n"
            . "#include <vector>\n"
            . "#include <string>\n"
            . "#include <algorithm>\n"
            . "#include <cmath>\n";

        $hasMain = preg_match('/\b(?:int|void)\s+main\s*\(/', $snippet) === 1;

        if ($hasMain) {
            $prefix = '';
            if (! str_contains($snippet, '#include')) {
                $prefix .= $standardHeaders;
            }
            if (! preg_match('/using\s+namespace\s+std\s*;/', $snippet)) {
                $prefix .= "using namespace std;\n";
            }
            // Convert non-standard `void main()` to `int main()` for GCC 14
            $fixedMain = preg_replace('/\bvoid\s+main\s*\(/', 'int main(', $snippet) ?? $snippet;

            return $prefix . $fixedMain;
        }

        // Separate any top-level #include or `using namespace` directives from body lines
        $directiveLines = [];
        $bodyLines = [];
        foreach (preg_split('/\R/', $snippet) ?: [] as $line) {
            if (preg_match('/^\s*(#include\b|using\s+namespace\b)/', $line) === 1) {
                $directiveLines[] = $line;
            } else {
                $bodyLines[] = $line;
            }
        }

        $headerBlock = $standardHeaders . "using namespace std;\n";
        if (count($directiveLines) > 0) {
            $headerBlock .= implode("\n", $directiveLines) . "\n";
        }

        return $headerBlock
            . "int main() {\n"
            . implode("\n", $bodyLines) . "\n"
            . "return 0;\n"
            . "}\n";
    }

    private function normalizeTraceOutput(string $value): string
    {
        $normalized = str_replace(["\r\n", "\r"], "\n", trim($value));
        // Trim trailing whitespace on each line
        $lines = array_map(static fn (string $l): string => rtrim($l), explode("\n", $normalized));

        return trim(implode("\n", $lines));
    }

    private function cleanOptionText(string $option): string
    {
        $trimmed = trim($option);
        // Strip accidental "A) " / "B. " prefixes if an LLM emits them
        $stripped = preg_replace('/^[A-D][\)\.]\s+/i', '', $trimmed) ?? $trimmed;

        return $this->truncate(trim($stripped), 240);
    }

    /**
     * Deterministic beginner-safe fallback bank (C++ & Python) used only if the external AI API
     * is unavailable. Prioritizes questions matching the student's target weaknesses and ALWAYS
     * preserves each question's truthful `concept_tag` (never mislabels unrelated topics).
     *
     * @param  array<int, string>  $targetWeaknesses
     * @return array<int, array{
     *     concept_tag: string,
     *     question_type: string,
     *     question_text: string,
     *     code_snippet: string|null,
     *     options: array<int, string>,
     *     correct_index: int,
     *     explanation: string
     * }>
     */
    private function buildFallbackQuestions(array $targetWeaknesses, string $codingLanguage, int $count): array
    {
        $bank = $codingLanguage === 'python'
            ? $this->pythonFallbackBank()
            : $this->cppFallbackBank();

        $targetLookup = array_flip(array_map(
            static fn (string $t): string => WeaknessTaxonomy::normalize($t),
            $targetWeaknesses
        ));

        $matched = [];
        $general = [];
        foreach ($bank as $item) {
            if (isset($targetLookup[$item['concept_tag']])) {
                $matched[] = $item;
            } else {
                $general[] = $item;
            }
        }

        $ordered = array_merge($matched, $general);
        $selected = [];
        for ($i = 0; $i < $count; $i++) {
            $selected[] = $ordered[$i % count($ordered)];
        }

        return $selected;
    }

    /**
     * Beginner-safe C++ fallback bank (9th-grade fundamentals: I/O, syntax, variables, loops, edge cases).
     *
     * @return array<int, array{
     *     concept_tag: string,
     *     question_type: string,
     *     question_text: string,
     *     code_snippet: string|null,
     *     options: array<int, string>,
     *     correct_index: int,
     *     explanation: string
     * }>
     */
    private function cppFallbackBank(): array
    {
        return [
            [
                'concept_tag' => 'citire_afisare',
                'question_type' => QuizQuestion::TYPE_FIND_BUG,
                'question_text' => 'De ce nu compilează următorul fragment C++ care citește și afișează două numere?',
                'code_snippet' => "#include <iostream>\nusing namespace std;\nint main() {\n    int a, b;\n    cin << a << b;\n    cout << a + b;\n    return 0;\n}",
                'options' => [
                    'Linia 5: pentru citire cu cin trebuie folosit operatorul >>, nu <<',
                    'Linia 6: lipsește endl după a + b',
                    'Linia 4: a și b trebuiau declarate ca double',
                    'Linia 7: return 0 nu este permis în main()',
                ],
                'correct_index' => 0,
                'explanation' => 'Fluxul de intrare cin folosește operatorul de extracție >> (cin >> a >> b), în timp ce cout folosește <<.',
            ],
            [
                'concept_tag' => 'sintaxa_cpp',
                'question_type' => QuizQuestion::TYPE_FIND_BUG,
                'question_text' => 'Ce greșeală subtilă face ca acest cod să afișeze mereu „Egal” indiferent de valoarea inițială a lui x?',
                'code_snippet' => "int x = 3;\nif (x = 5) {\n    cout << \"Egal\";\n} else {\n    cout << \"Diferit\";\n}",
                'options' => [
                    'Linia 2: s-a folosit = (atribuire) în loc de == (comparație)',
                    'Linia 1: x trebuie inițializat cu 0',
                    'Linia 3: șirurile trebuie puse între apostrofuri simple',
                    'Linia 4: else necesită o condiție în paranteze',
                ],
                'correct_index' => 0,
                'explanation' => 'În C++, x = 5 îi atribuie lui x valoarea 5 (care este nenulă, deci evaluată ca true). Pentru testarea egalității se folosește ==.',
            ],
            [
                'concept_tag' => 'conditii_limita',
                'question_type' => QuizQuestion::TYPE_CODE_TRACE,
                'question_text' => 'Ce valoare afișează următorul fragment de cod C++?',
                'code_snippet' => "int s = 0;\nfor (int i = 1; i <= 4; i++) {\n    if (i % 2 == 0) s += i;\n}\ncout << s;",
                'options' => ['4', '6', '10', '2'],
                'correct_index' => 1,
                'explanation' => 'Bucla parcurge i = 1, 2, 3, 4. Valorile pare sunt 2 și 4, deci suma s devine 2 + 4 = 6.',
            ],
            [
                'concept_tag' => 'tipuri_date_overflow',
                'question_type' => QuizQuestion::TYPE_CODE_TRACE,
                'question_text' => 'Ce valoare afișează fragmentul de cod pentru a = 5 și b = 2?',
                'code_snippet' => "int a = 5, b = 2;\ndouble r = a / b;\ncout << r;",
                'options' => ['2.5', '2', '3', 'Eroare de compilare'],
                'correct_index' => 1,
                'explanation' => 'Deoarece atât a cât și b sunt int, împărțirea a / b se face întreg (rezultat 2), și abia apoi este convertită la double. Pentru 2.5 trebuie (double)a / b.',
            ],
            [
                'concept_tag' => 'initializare_variabile',
                'question_type' => QuizQuestion::TYPE_MULTIPLE_CHOICE,
                'question_text' => 'Ce se întâmplă în C++ dacă aduni numere într-o variabilă locală `int suma;` declarată în `main()` fără să o inițializezi cu `0`?',
                'code_snippet' => null,
                'options' => [
                    'Este inițializată automat cu 0 de compilator',
                    'Conține o valoare reziduală nedefinită din memorie, ducând la rezultat greșit',
                    'Programul nu compilează din cauza unei erori de sintaxă',
                    'Este inițializată automat cu 1',
                ],
                'correct_index' => 1,
                'explanation' => 'Variabilele locale neinițializate din C++ păstrează conținutul anterior al memoriei (valoare nedefinită), de aceea acumulatorii precum suma trebuie inițializați explicit cu 0.',
            ],
            [
                'concept_tag' => 'bucle_infinite',
                'question_type' => QuizQuestion::TYPE_FIND_BUG,
                'question_text' => 'Pe ce linie se află greșeala care provoacă o buclă infinită?',
                'code_snippet' => "int n = 5;\nint i = 1;\nwhile (i <= n) {\n    cout << i << \" \";\n    n++;\n}",
                'options' => [
                    'Linia 3: condiția trebuia să fie i < n',
                    'Linia 5: se incrementează n++ în loc de i++',
                    'Linia 2: i trebuia inițializat cu 0',
                    'Linia 4: lipsește endl după afișare',
                ],
                'correct_index' => 1,
                'explanation' => 'Variabila i rămâne mereu 1 în timp ce n crește continuu, deci condiția i <= n rămâne mereu adevărată. Trebuie incrementat i++.',
            ],
            [
                'concept_tag' => 'logica_algoritmica',
                'question_type' => QuizQuestion::TYPE_CODE_TRACE,
                'question_text' => 'Ce afișează fragmentul de cod care extrage ultima cifră a lui n?',
                'code_snippet' => "int n = 247;\nint s = (n % 10) + ((n / 10) % 10);\ncout << s;",
                'options' => ['9', '11', '13', '6'],
                'correct_index' => 1,
                'explanation' => 'n % 10 este ultima cifră (7), iar (n / 10) % 10 este cifra zecilor (4). Suma lor este 7 + 4 = 11.',
            ],
        ];
    }

    /**
     * Beginner-safe Python fallback bank (fundamentals: I/O, types, loops, variables, edge cases).
     *
     * @return array<int, array{
     *     concept_tag: string,
     *     question_type: string,
     *     question_text: string,
     *     code_snippet: string|null,
     *     options: array<int, string>,
     *     correct_index: int,
     *     explanation: string
     * }>
     */
    private function pythonFallbackBank(): array
    {
        return [
            [
                'concept_tag' => 'citire_afisare',
                'question_type' => QuizQuestion::TYPE_FIND_BUG,
                'question_text' => 'Dacă utilizatorul introduce 3 și 4, de ce acest cod afișează 34 în loc de 7?',
                'code_snippet' => "a = input()\nb = input()\nprint(a + b)",
                'options' => [
                    'input() returnează string, deci + concatenează textul în loc să adune numere',
                    'Operatorul + nu funcționează pe numere întregi în Python',
                    'Lipsea virgula între a și b în print()',
                    'Variabilele trebuie declarate mai întâi cu int a, b',
                ],
                'correct_index' => 0,
                'explanation' => 'În Python, input() întoarce mereu un șir de caractere (str). Pentru adunare aritmetică trebuie convertit cu int(input()).',
            ],
            [
                'concept_tag' => 'conditii_limita',
                'question_type' => QuizQuestion::TYPE_CODE_TRACE,
                'question_text' => 'Ce afișează următorul fragment de cod Python?',
                'code_snippet' => "s = 0\nfor i in range(1, 5):\n    if i % 2 == 0:\n        s += i\nprint(s)",
                'options' => ['4', '6', '10', '2'],
                'correct_index' => 1,
                'explanation' => 'range(1, 5) generează valorile 1, 2, 3, 4 (capătul superior 5 este exclus). Valorile pare sunt 2 și 4, deci suma este 6.',
            ],
            [
                'concept_tag' => 'bucle_infinite',
                'question_type' => QuizQuestion::TYPE_FIND_BUG,
                'question_text' => 'De ce acest cod Python intră într-o buclă infinită?',
                'code_snippet' => "n = 5\ni = 1\nwhile i <= n:\n    print(i)\n    n += 1",
                'options' => [
                    'Lipsea comanda break în interiorul while',
                    'Se incrementează n în loc de i la linia 5',
                    'Condiția trebuia să fie i < n',
                    'Variabila i trebuie inițializată cu 0',
                ],
                'correct_index' => 1,
                'explanation' => 'Valoarea lui i rămâne 1 în timp ce limita n crește la fiecare pas, deci i <= n rămâne mereu True. Trebuie folosit i += 1.',
            ],
            [
                'concept_tag' => 'tipuri_date_overflow',
                'question_type' => QuizQuestion::TYPE_CODE_TRACE,
                'question_text' => 'Ce afișează următorul fragment de cod Python?',
                'code_snippet' => "a = 7\nb = 2\nprint(a // b, a % b)",
                'options' => ['3.5 1', '3 1', '3 0', '4 1'],
                'correct_index' => 1,
                'explanation' => 'Operatorul // face împărțire întreagă (7 // 2 == 3), iar % returnează restul împărțirii (7 % 2 == 1).',
            ],
            [
                'concept_tag' => 'initializare_variabile',
                'question_type' => QuizQuestion::TYPE_MULTIPLE_CHOICE,
                'question_text' => 'Cu ce valoare trebuie inițializată variabila `produs` înainte de a înmulți într-o buclă toate elementele unei liste?',
                'code_snippet' => null,
                'options' => [
                    '0, la fel ca la calculul sumei',
                    '1, deoarece 1 este elementul neutru al înmulțirii',
                    '-1, pentru a accepta numere negative',
                    'Nu trebuie inițializată înainte de buclă',
                ],
                'correct_index' => 1,
                'explanation' => 'Dacă produs ar fi inițializat cu 0, orice înmulțire ar rămâne 0. Elementul neutru al înmulțirii este 1.',
            ],
            [
                'concept_tag' => 'logica_algoritmica',
                'question_type' => QuizQuestion::TYPE_CODE_TRACE,
                'question_text' => 'Ce afișează fragmentul de cod Python care prelucrează ultimele două cifre ale lui n?',
                'code_snippet' => "n = 247\ns = (n % 10) + ((n // 10) % 10)\nprint(s)",
                'options' => ['9', '11', '13', '6'],
                'correct_index' => 1,
                'explanation' => 'n % 10 este ultima cifră (7), iar (n // 10) % 10 este cifra zecilor (4). Suma lor este 11.',
            ],
        ];
    }

    private function truncate(string $text, int $maxChars): string
    {
        if (mb_strlen($text) <= $maxChars) {
            return $text;
        }

        return mb_substr($text, 0, $maxChars - 3) . '...';
    }
}
