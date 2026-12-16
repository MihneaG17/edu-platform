<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Problem extends Model
{
    use HasUuids;

    protected $table = 'problems';

    public const UPDATED_AT = null;

    protected $fillable = [
        'classroom_id',
        'lesson_id',
        'is_public',
        'name',
        'description',
        'difficulty',
        'time_limit_ms',
        'memory_limit_mb',
        'concept_tags',
    ];

    protected function casts(): array
    {
        return [
            'is_public' => 'boolean',
            'time_limit_ms' => 'integer',
            'memory_limit_mb' => 'integer',
        ];
    }

    protected function conceptTags(): Attribute
    {
        return Attribute::make(
            get: function (?string $value): array {
                if ($value === null || $value === '{}') {
                    return [];
                }


                $trimmed = trim($value, '{}');
                if ($trimmed === '') {
                    return [];
                }

                return array_map(
                    fn(string $tag) => trim($tag, '" '),
                    explode(',', $trimmed)
                );
            },
            set: function (?array $tags): ?string {
                if ($tags === null) {
                    return null;
                }

                $escaped = array_map(
                    fn(string $tag) => '"' . str_replace('"', '\\"', trim($tag)) . '"',
                    array_filter($tags, fn($t) => trim((string) $t) !== '')
                );

                return '{' . implode(',', $escaped) . '}';

            }
        );
    }

    public function classroom(): BelongsTo
    {
        return $this->belongsTo(Classroom::class, 'classroom_id');
    }

    public function lesson(): BelongsTo
    {
        return $this->belongsTo(CurriculumLesson::class, 'lesson_id');
    }

    public function testCases(): HasMany
    {
        return $this->hasMany(TestCase::class, 'problem_id');
    }

    public function publicTestCases(): HasMany
    {
        return $this->hasMany(TestCase::class, 'problem_id')->where('is_hidden', false);
    }
}