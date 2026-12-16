<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CurriculumLesson extends Model
{
    use HasUuids;

    protected $table = 'curriculum_lessons';

    public const UPDATED_AT = null;

    protected $fillable = [
        'chapter_id',
        'slug',
        'title',
        'content_markdown',
        'concept_tags',
        'order_index',
    ];

    protected $hidden = ['embedding'];

    protected function casts(): array
    {
        return [
            'order_index' => 'integer',
        ];
    }

    protected function conceptTags(): Attribute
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
                    array_map(fn (string $tag) => trim($tag, '" '), explode(',', $trimmed)),
                    fn (string $tag) => $tag !== ''
                ));
            },
            set: function (?array $tags): ?string {
                if ($tags === null) {
                    return null;
                }
                $escaped = array_map(
                    fn (string $tag) => '"' . str_replace('"', '\\"', trim($tag)) . '"',
                    array_filter($tags, fn ($t) => trim((string) $t) !== '')
                );

                return '{' . implode(',', $escaped) . '}';
            }
        );
    }

    public function chapter(): BelongsTo
    {
        return $this->belongsTo(CurriculumChapter::class, 'chapter_id');
    }

    public function problems(): HasMany
    {
        return $this->hasMany(Problem::class, 'lesson_id')
            ->where('is_public', true)
            ->orderBy('created_at');
    }
}
