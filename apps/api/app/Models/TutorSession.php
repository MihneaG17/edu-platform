<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TutorSession extends Model
{
    use HasUuids;

    protected $table = 'tutor_sessions';

    public const UPDATED_AT = null;

    protected $fillable = [
        'problem_id',
        'student_id',
        'submission_id',
        'hints_given_count',
    ];

    protected function casts(): array
    {
        return [
            'hints_given_count' => 'integer',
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

    public function submission(): BelongsTo
    {
        return $this->belongsTo(Submission::class, 'submission_id');
    }

    public function messages(): HasMany
    {
        return $this->hasMany(TutorMessage::class, 'session_id')->orderBy('created_at');
    }
}
