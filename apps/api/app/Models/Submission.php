<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Submission extends Model
{
    use HasUuids;

    protected $table = 'submissions';

    public const UPDATED_AT = null;

    protected $fillable = [
        'problem_id',
        'student_id',
        'source_code',
        'coding_language',
        'status',
        'score',
        'execution_time_ms',
        'memory_used_kb',
        'telemetry',
    ];

    protected function casts(): array
    {
        return [
            'score' => 'integer',
            'execution_time_ms' => 'integer',
            'memory_used_kb' => 'integer',
            'telemetry' => 'array',
        ];
    }

    public function problem(): BelongsTo
    {
        return $this->belongsTo(Problem::class, 'problem_id');
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Profile::class, 'student_id');
    }

    public function analysis(): HasOne
    {
        return $this->hasOne(AiSessionAnalysis::class, 'submission_id', 'id');
    }
}
