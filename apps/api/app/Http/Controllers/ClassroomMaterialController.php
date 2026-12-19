<?php

namespace App\Http\Controllers;

use App\Jobs\IndexClassroomMaterialJob;
use App\Models\Classroom;
use App\Models\ClassroomMaterial;
use App\Models\Profile;
use App\Services\EmbeddingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Smalot\PdfParser\Parser as PdfParser;
use Throwable;

class ClassroomMaterialController extends Controller
{
    private const MAX_CONTENT_CHARS = 200000;

    private const ASYNC_INDEX_CHAR_THRESHOLD = 4000;
    public function index(Request $request, string $classroomId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()->find($classroomId);
        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if (! $this->canViewClassroom($profile, $classroom)) {
            return response()->json(['message' => 'Nu ai acces la materialele acestei clase.'], 403);
        }

        $materials = ClassroomMaterial::query()
            ->withCount('chunks')
            ->where('classroom_id', $classroom->id)
            ->orderByDesc('created_at')
            ->get(['id', 'classroom_id', 'title', 'content_text', 'created_at']);

        return response()->json([
            'materials' => $materials,
        ]);
    }

    public function store(
        Request $request,
        string $classroomId,
        EmbeddingService $embeddingService
    ): JsonResponse {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()->find($classroomId);
        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if ($classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Doar profesorul proprietar poate încărca materiale.'], 403);
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'min:2', 'max:150'],
            'content_text' => ['nullable', 'string', 'max:' . self::MAX_CONTENT_CHARS],
            'file' => ['nullable', 'file', 'mimes:txt,md,pdf', 'max:10240'],
        ]);

        $contentText = trim((string) ($validated['content_text'] ?? ''));
        $isPdfUpload = false;

        if ($request->hasFile('file')) {
            $uploaded = $request->file('file');
            $extension = strtolower((string) $uploaded?->getClientOriginalExtension());
            $mimeType = strtolower((string) $uploaded?->getMimeType());
            $isPdfUpload = $extension === 'pdf' || $mimeType === 'application/pdf';

            if ($isPdfUpload) {
                $extracted = $this->extractPdfText((string) $uploaded?->getRealPath());
                if ($extracted === null || $extracted === '') {
                    return response()->json([
                        'message' => 'Nu s-a putut extrage text din fișierul PDF. Asigură-te că PDF-ul conține text selectabil (nu doar imagini scanate).',
                    ], 422);
                }
                $contentText = $extracted;
            } else {
                $fileContent = $uploaded ? file_get_contents($uploaded->getRealPath()) : false;
                if (is_string($fileContent)) {
                    $cleaned = $this->sanitizeExtractedText($fileContent);
                    if ($cleaned !== '') {
                        $contentText = $cleaned;
                    }
                }
            }
        }

        if ($contentText === '') {
            return response()->json([
                'message' => 'Introdu textul materialului sau încarcă un fișier .txt, .md sau .pdf.',
            ], 422);
        }

        if (mb_strlen($contentText) > self::MAX_CONTENT_CHARS) {
            $contentText = mb_substr($contentText, 0, self::MAX_CONTENT_CHARS);
        }

        /** @var ClassroomMaterial $material */
        $material = ClassroomMaterial::query()->create([
            'classroom_id' => $classroom->id,
            'title' => trim($validated['title']),
            'content_text' => $contentText,
        ]);

        $shouldIndexAsync = $isPdfUpload || mb_strlen($contentText) > self::ASYNC_INDEX_CHAR_THRESHOLD;

        if ($shouldIndexAsync) {
            IndexClassroomMaterialJob::dispatch($material->id);
            $indexStats = [
                'mode' => 'async',
                'queued' => true,
                'chunks_created' => 0,
                'chunks_embedded' => 0,
            ];
        } else {
            $syncStats = $embeddingService->indexMaterial($material);
            $indexStats = [
                'mode' => 'sync',
                'queued' => false,
                'chunks_created' => $syncStats['chunks_created'],
                'chunks_embedded' => $syncStats['chunks_embedded'],
            ];
        }

        return response()->json([
            'material' => $material->loadCount('chunks'),
            'indexing' => $indexStats,
        ], 201);
    }

    private function extractPdfText(string $path): ?string
    {
        if ($path === '' || ! is_file($path)) {
            return null;
        }

        try {
            $parser = new PdfParser();
            $pdf = $parser->parseFile($path);
            $rawText = $pdf->getText();

            return $this->sanitizeExtractedText($rawText);
        } catch (Throwable) {
            return null;
        }
    }

    private function sanitizeExtractedText(string $text): string
    {
        // Strip UTF-8 BOM and null bytes (PostgreSQL rejects \x00 in TEXT columns).
        $cleaned = preg_replace('/^\xEF\xBB\xBF/', '', $text) ?? $text;
        $cleaned = str_replace("\0", '', $cleaned);
        $cleaned = preg_replace("/\r\n?/", "\n", $cleaned) ?? $cleaned;
        $cleaned = preg_replace("/\n{3,}/", "\n\n", $cleaned) ?? $cleaned;

        return trim($cleaned);
    }

    public function destroy(Request $request, string $classroomId, string $materialId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()->find($classroomId);
        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if ($classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces să ștergi materiale din această clasă.'], 403);
        }

        /** @var ClassroomMaterial|null $material */
        $material = ClassroomMaterial::query()
            ->where('id', $materialId)
            ->where('classroom_id', $classroom->id)
            ->first();

        if (! $material) {
            return response()->json(['message' => 'Materialul nu a fost găsit.'], 404);
        }

        $material->delete();

        return response()->json([
            'message' => 'Materialul a fost șters.',
        ]);
    }

    private function canViewClassroom(Profile $profile, Classroom $classroom): bool
    {
        if ($profile->role === 'teacher') {
            return $classroom->teacher_id === $profile->id;
        }

        return $classroom->students()->where('profiles.id', $profile->id)->exists();
    }
}
