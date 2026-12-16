<?php

namespace App\Http\Controllers;

use App\Models\Classroom;
use App\Models\ClassroomMaterial;
use App\Models\Profile;
use App\Services\EmbeddingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClassroomMaterialController extends Controller
{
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
            'content_text' => ['nullable', 'string', 'max:50000'],
            'file' => ['nullable', 'file', 'mimes:txt,md', 'max:2048'],
        ]);

        $contentText = trim((string) ($validated['content_text'] ?? ''));

        if ($request->hasFile('file')) {
            $uploaded = $request->file('file');
            $fileContent = $uploaded ? file_get_contents($uploaded->getRealPath()) : false;
            if (is_string($fileContent) && trim($fileContent) !== '') {
                $contentText = trim($fileContent);
            }
        }

        if ($contentText === '') {
            return response()->json([
                'message' => 'Introdu textul materialului sau încarcă un fișier .txt / .md.',
            ], 422);
        }

        /** @var ClassroomMaterial $material */
        $material = ClassroomMaterial::query()->create([
            'classroom_id' => $classroom->id,
            'title' => trim($validated['title']),
            'content_text' => $contentText,
        ]);

        $indexStats = $embeddingService->indexMaterial($material);

        return response()->json([
            'material' => $material->loadCount('chunks'),
            'indexing' => $indexStats,
        ], 201);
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
