<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClassroomMaterialChunk extends Model
{
    use HasUuids;

    protected $table = 'classroom_material_chunks';

    public $timestamps = false;

    protected $fillable = [
        'material_id',
        'chunk_index',
        'chunk_text',
    ];

    protected $hidden = ['embedding'];

    protected function casts(): array
    {
        return [
            'chunk_index' => 'integer',
        ];
    }

    public function material(): BelongsTo
    {
        return $this->belongsTo(ClassroomMaterial::class, 'material_id');
    }
}
