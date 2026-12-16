<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CurriculumGrade extends Model
{
    use HasUuids;

    protected $table = 'curriculum_grades';

    public $timestamps = false;

    protected $fillable = [
        'slug',
        'title',
        'order_index',
    ];

    protected function casts(): array
    {
        return [
            'order_index' => 'integer',
        ];
    }

    public function chapters(): HasMany
    {
        return $this->hasMany(CurriculumChapter::class, 'grade_id')->orderBy('order_index');
    }
}
