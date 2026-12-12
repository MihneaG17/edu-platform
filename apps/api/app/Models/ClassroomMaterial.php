<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClassroomMaterial extends Model
{
    use HasUuids;

    protected $table = 'classroom_materials';

    public const UPDATED_AT = null;

    protected $fillable = [
        'classroom_id',
        'title',
        'content_text',
    ];

    public function classroom(): BelongsTo
    {
        return $this->belongsTo(Classroom::class, 'classroom_id');
    }
}
