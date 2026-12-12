<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AiSessionAnalysis extends Model
{
    protected $table = 'ai_session_analyses';

    protected $primaryKey = 'submission_id';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = [
        'submission_id',
        'status',
        'teacher_summary',
        'weaknesses',
        'independence_level',
        'self_correction_observed',
        'error_pattern',
        'recommended_focus',
    ];

    protected function casts(): array
    {
        return [
            'self_correction_observed' => 'boolean',
        ];
    }

    /**
     * Convert PostgreSQL TEXT[] literal ('{"tag1","tag2"}') to/from PHP array.
     */
    protected function weaknesses(): Attribute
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
                        fn (string $tag) => trim($tag, '" '),
                        explode(',', $trimmed)
                    ),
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

    public function submission(): BelongsTo
    {
        return $this->belongsTo(Submission::class, 'submission_id');
    }
}
