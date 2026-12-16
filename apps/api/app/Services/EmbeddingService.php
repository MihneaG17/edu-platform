<?php

namespace App\Services;

use App\Models\ClassroomMaterial;
use App\Models\ClassroomMaterialChunk;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class EmbeddingService
{
    /**
     * Split long text into overlapping chunks (~700 chars with 100 char overlap).
     *
     * @return array<int, string>
     */
    public function chunkText(string $text, int $chunkSize = 700, int $overlap = 100): array
    {
        $normalized = trim(preg_replace("/\r\n?/", "\n", $text) ?? $text);
        if ($normalized === '') {
            return [];
        }

        $length = mb_strlen($normalized);
        if ($length <= $chunkSize) {
            return [$normalized];
        }

        $chunks = [];
        $step = max(1, $chunkSize - $overlap);
        $offset = 0;

        while ($offset < $length) {
            $slice = trim(mb_substr($normalized, $offset, $chunkSize));
            if ($slice !== '') {
                $chunks[] = $slice;
            }
            if ($offset + $chunkSize >= $length) {
                break;
            }
            $offset += $step;
        }

        return $chunks;
    }

    /**
     * Generate a 1536-dim embedding vector via the configured AI provider (Gemini or OpenAI).
     *
     * @return array<int, float>|null
     */
    public function embed(string $text): ?array
    {
        $trimmed = trim(mb_substr($text, 0, 2000));
        if ($trimmed === '') {
            return null;
        }

        $provider = strtolower((string) config('ai.provider', 'gemini'));

        try {
            if ($provider === 'openai') {
                $apiKey = trim((string) config('ai.openai.api_key'));
                if ($apiKey === '') {
                    return null;
                }
                $baseUrl = rtrim((string) config('ai.openai.base_url', 'https://api.openai.com/v1'), '/');
                $model = (string) config('ai.openai.embedding_model', 'text-embedding-3-small');

                $response = Http::timeout(10)
                    ->withToken($apiKey)
                    ->post("{$baseUrl}/embeddings", [
                        'model' => $model,
                        'input' => $trimmed,
                    ]);

                if (! $response->successful()) {
                    return null;
                }

                $values = data_get($response->json(), 'data.0.embedding');

                return is_array($values) && count($values) > 0
                    ? array_map('floatval', $values)
                    : null;
            }

            $apiKey = trim((string) config('ai.gemini.api_key'));
            if ($apiKey === '') {
                return null;
            }
            $baseUrl = rtrim((string) config('ai.gemini.base_url', 'https://generativelanguage.googleapis.com/v1beta'), '/');
            $model = (string) config('ai.gemini.embedding_model', 'gemini-embedding-001');

            $response = Http::timeout(10)
                ->post("{$baseUrl}/models/{$model}:embedContent?key={$apiKey}", [
                    'content' => [
                        'parts' => [['text' => $trimmed]],
                    ],
                    'outputDimensionality' => 1536,
                ]);

            if (! $response->successful()) {
                return null;
            }

            $values = data_get($response->json(), 'embedding.values');

            return is_array($values) && count($values) > 0
                ? array_map('floatval', $values)
                : null;
        } catch (Throwable $e) {
            Log::debug('Embedding generation failed', ['error' => $e->getMessage()]);

            return null;
        }
    }

    /**
     * @param  array<int, float>  $vector
     */
    public function toVectorLiteral(array $vector): string
    {
        return '[' . implode(',', $vector) . ']';
    }

    /**
     * Chunk a ClassroomMaterial and store pgvector embeddings when available.
     *
     * @return array{chunks_created: int, chunks_embedded: int}
     */
    public function indexMaterial(ClassroomMaterial $material): array
    {
        $chunks = $this->chunkText($material->content_text);
        $isPgsql = DB::getDriverName() === 'pgsql';

        ClassroomMaterialChunk::query()->where('material_id', $material->id)->delete();

        $embeddedCount = 0;

        foreach ($chunks as $idx => $chunkText) {
            /** @var ClassroomMaterialChunk $chunk */
            $chunk = ClassroomMaterialChunk::query()->create([
                'material_id' => $material->id,
                'chunk_index' => $idx,
                'chunk_text' => $chunkText,
            ]);

            if ($isPgsql) {
                $vector = $this->embed($material->title . "\n" . $chunkText);
                if ($vector !== null) {
                    $literal = $this->toVectorLiteral($vector);
                    DB::statement(
                        'UPDATE classroom_material_chunks SET embedding = ?::vector WHERE id = ?',
                        [$literal, $chunk->id]
                    );
                    if ($idx === 0) {
                        DB::statement(
                            'UPDATE classroom_materials SET embedding = ?::vector WHERE id = ?',
                            [$literal, $material->id]
                        );
                    }
                    $embeddedCount++;
                }
            }
        }

        return [
            'chunks_created' => count($chunks),
            'chunks_embedded' => $embeddedCount,
        ];
    }
}
