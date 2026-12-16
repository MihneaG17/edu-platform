<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CurriculumChapter extends Model
{
    use HasUuids;

    protected $table = 'curriculum_chapters';

    public $timestamps = false;

    protected $fillable = [
        'grade_id',
        'slug',
        'title',
        'description',
        'order_index',
    ];

    protected function casts(): array
    {
        return [
            'order_index' => 'integer',
        ];
    }

    public function grade(): BelongsTo
    {
        return $this->belongsTo(CurriculumGrade::class, 'grade_id');
    }

    public function lessons(): HasMany
    {
        return $this->hasMany(CurriculumLesson::class, 'chapter_id')->orderBy('order_index');
    }
}
