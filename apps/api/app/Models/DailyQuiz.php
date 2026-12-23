<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DailyQuiz extends Model
{
    use HasUuids;

    public const SOURCE_AI_WEAKNESSES = 'ai_weaknesses';
    public const SOURCE_CLASSROOM_CONCEPTS = 'classroom_concepts';
    public const SOURCE_CATALOG_FALLBACK = 'catalog_fallback';

    /**
     * @var array<int, string>
     */
    public const VALID_SOURCE_TYPES = [
        self::SOURCE_AI_WEAKNESSES,
        self::SOURCE_CLASSROOM_CONCEPTS,
        self::SOURCE_CATALOG_FALLBACK,
    ];

    /**
     * @var array<int, string>
     */
    public const VALID_LANGUAGES = ['cpp', 'python'];

    protected $table = 'daily_quizzes';

    public const UPDATED_AT = null;

    protected $fillable = [
        'student_id',
        'quiz_date',
        'coding_language',
        'target_weaknesses',
        'source_type',
        'score',
        'total_questions',
        'xp_awarded',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'quiz_date' => 'date:Y-m-d',
            'score' => 'integer',
            'total_questions' => 'integer',
            'xp_awarded' => 'integer',
            'completed_at' => 'datetime',
        ];
    }

    /**
     * PostgreSQL TEXT[] accessor/mutator (also compatible with SQLite TEXT in PHPUnit).
     */
    protected function targetWeaknesses(): Attribute
    {
        return Attribute::make(
            get: function (?string $value): array {
                if ($value === null || $value === '' || $value === '{}') {
                    return [];
                }

                $trimmed = trim($value, '{}');
                if ($trimmed === '') {
                    return [];
                }

                return array_values(array_filter(
                    array_map(
                        static fn (string $tag): string => str_replace('\\"', '"', trim($tag, '" ')),
                        explode(',', $trimmed)
                    ),
                    static fn (string $tag): bool => $tag !== ''
                ));
            },
            set: function (?array $tags): string {
                if ($tags === null || $tags === []) {
                    return '{}';
                }

                $escaped = array_map(
                    static fn (string $tag): string => '"' . str_replace('"', '\\"', trim($tag)) . '"',
                    array_filter($tags, static fn ($t): bool => trim((string) $t) !== '')
                );

                return '{' . implode(',', $escaped) . '}';
            }
        );
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Profile::class, 'student_id');
    }

    public function questions(): HasMany
    {
        return $this->hasMany(QuizQuestion::class, 'quiz_id')->orderBy('order_index');
    }

    public function isCompleted(): bool
    {
        return $this->completed_at !== null;
    }

    public function answeredCount(): int
    {
        if ($this->relationLoaded('questions')) {
            return $this->questions->whereNotNull('student_answer_index')->count();
        }

        return $this->questions()->whereNotNull('student_answer_index')->count();
    }

    public function progressStatus(): string
    {
        if ($this->isCompleted()) {
            return 'completed';
        }

        return $this->answeredCount() > 0 ? 'in_progress' : 'not_started';
    }
}
