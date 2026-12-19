<?php

namespace App\Jobs;

use App\Models\ClassroomMaterial;
use App\Services\EmbeddingService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Throwable;

class IndexClassroomMaterialJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    /**
     * @var array<int, int>
     */
    public array $backoff = [10, 30, 60];

    public int $timeout = 120;

    public function __construct(
        public readonly string $materialId
    ) {}

    public function handle(EmbeddingService $embeddingService): void
    {
        /** @var ClassroomMaterial|null $material */
        $material = ClassroomMaterial::query()->find($this->materialId);

        if (! $material) {
            Log::warning('IndexClassroomMaterialJob: material not found', [
                'material_id' => $this->materialId,
            ]);

            return;
        }

        $stats = $embeddingService->indexMaterial($material);

        Log::info('IndexClassroomMaterialJob completed', [
            'material_id' => $material->id,
            'chunks_created' => $stats['chunks_created'],
            'chunks_embedded' => $stats['chunks_embedded'],
        ]);
    }

    public function failed(?Throwable $exception): void
    {
        Log::error('IndexClassroomMaterialJob failed permanently', [
            'material_id' => $this->materialId,
            'error' => $exception?->getMessage(),
        ]);
    }
}
