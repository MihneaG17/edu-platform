<?php

namespace App\Services;

use App\Exceptions\AiTutorException;
use App\Models\Problem;
use App\Models\Submission;
use App\Models\TutorMessage;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use RuntimeException;

class SessionAnalysisService
{
    /**
     * Controlled taxonomy of weakness tags so classroom-level aggregation stays consistent.
     *
     * @var array<int, string>
     */
    public const STANDARD_WEAKNESS_TAGS = [
        'sintaxa_cpp',
        'conditii_limita',
        'bucle_infinite',
        'gestionare_memorie',
        'citire_afisare',
        'logica_algoritmica',
        'complexitate_timp',
        'structuri_date',
        'tipuri_date_overflow',
        'recursivitate',
        'initializare_variabile',
        'cazuri_particulare',
    ];

    /**
     * @var array<int, string>
     */
    public const VALID_INDEPENDENCE_LEVELS = ['high', 'medium', 'low'];

    /**
     * @var array<int, string>
     */
    public const VALID_ERROR_PATTERNS = [
        'syntax',
        'logic_edge_cases',
        'complexity',
        'io_format',
        'runtime_memory',
        'none',
    ];

    /**
     * Analyze a submission's telemetry JSON and tutor conversation history via LLM Structured Output.
     *
     * @param  Collection<int, TutorMessage>  $tutorMessages
     * @return array{
     *     teacher_summary: string,
     *     weaknesses: array<int, string>,
     *     independence_level: string,
     *     self_correction_observed: bool,
     *     error_pattern: string,
     *     recommended_focus: string
     * }
     */
    public function analyze(
        Submission $submission,
        Problem $problem,
        Collection $tutorMessages
    ): array {
        $provider = strtolower((string) config('ai.provider', 'gemini'));
        $allowedTags = $this->buildAllowedWeaknessTags($problem);

        $systemPrompt = $this->buildSystemPrompt($allowedTags);
        $userPrompt = $this->buildAnalysisPrompt($submission, $problem, $tutorMessages);

        $rawJson = match ($provider) {
            'openai' => $this->callOpenAi($systemPrompt, $userPrompt),
            'gemini' => $this->callGemini($systemPrompt, $userPrompt),
            default => throw new AiTutorException(
                "Provider AI necunoscut pentru analiză: '{$provider}'.",
                503
            ),
        };

        return $this->parseAndValidateResponse($rawJson, $allowedTags);
    }

    /**
     * @return array<int, string>
     */
    public function buildAllowedWeaknessTags(Problem $problem): array
    {
        $problemTags = [];
        if (is_array($problem->concept_tags)) {
            foreach ($problem->concept_tags as $tag) {
                $normalized = $this->normalizeTag((string) $tag);
                if ($normalized !== '') {
                    $problemTags[] = $normalized;
                }
            }
        }

        return array_values(array_unique(array_merge($problemTags, self::STANDARD_WEAKNESS_TAGS)));
    }

    /**
     * @param  array<int, string>  $allowedTags
     */
    private function buildSystemPrompt(array $allowedTags): string
    {
        $tagList = implode(', ', $allowedTags);
        $errorPatterns = implode(', ', self::VALID_ERROR_PATTERNS);

        return <<<TXT
Ești un Agent AI de Analiză Pedagogică pentru profesori de informatică.
Primești telemetria unei sesiuni de rezolvare (timp total, timp activ de tastare, pauze lungi, frecvența și cronologia erorilor, paste-uri mari), codul sursă al elevului și conversația cu Tutorul AI.

Răspunde EXCLUSIV cu un obiect JSON valid (fără markdown, fără text suplimentar) respectând exact această schemă:
{
  "teacher_summary": "Rezumat concis de 2–4 propoziții în limba română pentru profesor despre cum a abordat elevul problema, unde s-a blocat și dacă s-a corectat singur.",
  "weaknesses": ["tag_1", "tag_2"],
  "independence_level": "high | medium | low",
  "self_correction_observed": true,
  "error_pattern": "{$errorPatterns}",
  "recommended_focus": "O singură propoziție concretă cu ce merită consolidat cu elevul la oră."
}

REGULI STRICTE:
1. "weaknesses": alege 0 până la 5 tag-uri EXCLUSIV din această listă controlată (folosește exact aceleași denumiri snake_case):
   [{$tagList}]
   Dacă elevul a rezolvat din prima, curat, fără erori și fără indicii, returnează [] (listă goală).
2. "independence_level":
   - "high": rezolvare fără indicii sau cu maxim 1 indiciu Nivel 1 și puține încercări.
   - "medium": 1–3 indicii sau câteva erori depășite prin auto-corectare.
   - "low": dependență mare de tutor (indicii Nivel 3 / multe mesaje), blocaje repetate, paste-uri mari suspecte sau nerezolvat după multiple încercări.
3. "self_correction_observed": true dacă din error_timeline și mesajele tutorului se observă că elevul a reparat o eroare anterioară (de compilare sau logică); altfel false.
4. "error_pattern": alege exact una dintre valorile: {$errorPatterns}.
5. Toate textele ("teacher_summary", "recommended_focus") trebuie scrise clar și profesionist în limba română.
TXT;
    }

    /**
     * @param  Collection<int, TutorMessage>  $tutorMessages
     */
    private function buildAnalysisPrompt(
        Submission $submission,
        Problem $problem,
        Collection $tutorMessages
    ): string {
        $maxCodeChars = (int) config('ai.analysis.max_code_chars', 8000);
        $maxTutorMessages = (int) config('ai.analysis.max_tutor_messages', 20);

        $telemetry = is_array($submission->telemetry) ? $submission->telemetry : [];
        $telemetryJson = json_encode($telemetry, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) ?: '{}';

        $tags = is_array($problem->concept_tags) && count($problem->concept_tags) > 0
            ? implode(', ', $problem->concept_tags)
            : 'nespecificate';

        $sections = [];
        $sections[] = "=== PROBLEMĂ ===\n"
            . "Titlu: {$problem->name}\n"
            . "Dificultate: {$problem->difficulty}\n"
            . "Concepte: {$tags}\n"
            . "Enunț:\n" . $this->truncate($problem->description, 2000);

        $sections[] = "=== SUBMISIE ===\n"
            . "Status final: {$submission->status}\n"
            . "Scor: {$submission->score}\n"
            . "Limbaj: {$submission->coding_language}\n"
            . "Timp execuție (ms): " . ($submission->execution_time_ms ?? 'N/A');

        $sections[] = "=== TELEMETRIE SESIUNE (JSON) ===\n{$telemetryJson}";

        $sections[] = "=== COD SURSĂ TRIMIS ===\n"
            . $this->truncate($submission->source_code, $maxCodeChars);

        if ($tutorMessages->isNotEmpty()) {
            $lines = [];
            foreach ($tutorMessages->slice(-$maxTutorMessages) as $msg) {
                $roleLabel = $msg->sender === 'tutor'
                    ? 'TUTOR (Nivel ' . ($msg->hint_level ?? '?') . ')'
                    : 'ELEV';
                $lines[] = "[{$roleLabel}]: " . $this->truncate($msg->content, 500);
            }
            $sections[] = "=== CONVERSAȚIE TUTOR AI ===\n" . implode("\n", $lines);
        } else {
            $sections[] = "=== CONVERSAȚIE TUTOR AI ===\n(Elevul nu a folosit Tutorul AI în această sesiune.)";
        }

        return implode("\n\n", $sections);
    }

    private function callGemini(string $systemPrompt, string $userPrompt): string
    {
        $apiKey = trim((string) config('ai.gemini.api_key'));
        if ($apiKey === '') {
            throw new AiTutorException(
                'GEMINI_API_KEY nu este configurat pentru analiza asincronă a sesiunii.',
                503
            );
        }

        $model = (string) config('ai.gemini.model', 'gemini-3.5-flash-lite');
        $baseUrl = rtrim((string) config('ai.gemini.base_url', 'https://generativelanguage.googleapis.com/v1beta'), '/');
        $timeout = (int) config('ai.analysis.timeout_seconds', 45);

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
                        'maxOutputTokens' => 2048,
                        'responseMimeType' => 'application/json',
                    ],
                ]);
        } catch (ConnectionException $e) {
            Log::warning('Gemini analysis connection error', ['error' => $e->getMessage()]);
            throw new RuntimeException('Eroare de conexiune la Gemini API: ' . $e->getMessage(), 0, $e);
        }

        if (! $response->successful()) {
            Log::warning('Gemini analysis API error', [
                'status' => $response->status(),
                'body' => $this->truncate($response->body(), 500),
            ]);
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
            throw new RuntimeException('Gemini API nu a returnat un conținut JSON valid.');
        }

        return $text;
    }

    private function callOpenAi(string $systemPrompt, string $userPrompt): string
    {
        $apiKey = trim((string) config('ai.openai.api_key'));
        if ($apiKey === '') {
            throw new AiTutorException(
                'OPENAI_API_KEY nu este configurat pentru analiza asincronă a sesiunii.',
                503
            );
        }

        $model = (string) config('ai.openai.model', 'gpt-4o-mini');
        $baseUrl = rtrim((string) config('ai.openai.base_url', 'https://api.openai.com/v1'), '/');
        $timeout = (int) config('ai.analysis.timeout_seconds', 45);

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
                    'max_tokens' => 700,
                    'response_format' => ['type' => 'json_object'],
                ]);
        } catch (ConnectionException $e) {
            Log::warning('OpenAI analysis connection error', ['error' => $e->getMessage()]);
            throw new RuntimeException('Eroare de conexiune la OpenAI API: ' . $e->getMessage(), 0, $e);
        }

        if (! $response->successful()) {
            Log::warning('OpenAI analysis API error', [
                'status' => $response->status(),
                'body' => $this->truncate($response->body(), 500),
            ]);
            throw new RuntimeException("OpenAI API a returnat status HTTP {$response->status()}.");
        }

        $text = data_get($response->json(), 'choices.0.message.content');
        if (! is_string($text) || trim($text) === '') {
            throw new RuntimeException('OpenAI API nu a returnat un conținut JSON valid.');
        }

        return trim($text);
    }

    /**
     * @param  array<int, string>  $allowedTags
     * @return array{
     *     teacher_summary: string,
     *     weaknesses: array<int, string>,
     *     independence_level: string,
     *     self_correction_observed: bool,
     *     error_pattern: string,
     *     recommended_focus: string
     * }
     */
    private function parseAndValidateResponse(string $rawJson, array $allowedTags): array
    {
        $cleaned = preg_replace('/^```(?:json)?\s*|\s*```$/i', '', trim($rawJson));
        $decoded = json_decode((string) $cleaned, true);

        if (! is_array($decoded)) {
            throw new RuntimeException('Răspunsul LLM pentru analiza sesiunii nu este un JSON valid.');
        }

        $summary = trim((string) ($decoded['teacher_summary'] ?? ''));
        if ($summary === '') {
            throw new RuntimeException('Răspunsul LLM nu conține câmpul teacher_summary.');
        }

        $allowedLookup = array_flip($allowedTags);
        $rawWeaknesses = is_array($decoded['weaknesses'] ?? null) ? $decoded['weaknesses'] : [];
        $normalizedWeaknesses = [];

        foreach ($rawWeaknesses as $tag) {
            $norm = $this->normalizeTag((string) $tag);
            if ($norm !== '' && isset($allowedLookup[$norm])) {
                $normalizedWeaknesses[] = $norm;
            }
        }
        $normalizedWeaknesses = array_slice(array_values(array_unique($normalizedWeaknesses)), 0, 5);

        $independence = strtolower(trim((string) ($decoded['independence_level'] ?? 'medium')));
        if (! in_array($independence, self::VALID_INDEPENDENCE_LEVELS, true)) {
            $independence = 'medium';
        }

        $selfCorrection = (bool) ($decoded['self_correction_observed'] ?? false);

        $errorPattern = strtolower(trim((string) ($decoded['error_pattern'] ?? 'none')));
        if (! in_array($errorPattern, self::VALID_ERROR_PATTERNS, true)) {
            $errorPattern = 'none';
        }

        $recommendedFocus = trim((string) ($decoded['recommended_focus'] ?? ''));
        if ($recommendedFocus === '') {
            $recommendedFocus = 'Continuă exersarea problemelor similare pentru consolidarea conceptelor.';
        }

        return [
            'teacher_summary' => $this->truncate($summary, 2000),
            'weaknesses' => $normalizedWeaknesses,
            'independence_level' => $independence,
            'self_correction_observed' => $selfCorrection,
            'error_pattern' => $errorPattern,
            'recommended_focus' => $this->truncate($recommendedFocus, 500),
        ];
    }

    private function normalizeTag(string $tag): string
    {
        $ascii = Str::ascii(mb_strtolower(trim($tag)));
        $snake = preg_replace('/[^a-z0-9]+/', '_', $ascii) ?? '';

        return trim($snake, '_');
    }

    private function truncate(string $text, int $maxChars): string
    {
        if (mb_strlen($text) <= $maxChars) {
            return $text;
        }

        return mb_substr($text, 0, $maxChars) . "\n... [trunchiat]";
    }
}
