<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Assignment extends Model
{
    use HasUuids;

    protected $table = 'assignments';

    public const UPDATED_AT = null;

    protected $fillable = [
        'classroom_id',
        'title',
        'description',
        'due_date',
        'assign_to_all',
    ];

    protected function casts(): array
    {
        return [
            'due_date' => 'datetime',
            'assign_to_all' => 'boolean',
        ];
    }

    public function classroom(): BelongsTo
    {
        return $this->belongsTo(Classroom::class, 'classroom_id');
    }

    public function problems(): BelongsToMany
    {
        return $this->belongsToMany(
            Problem::class,
            'assignment_problems',
            'assignment_id',
            'problem_id'
        )->withPivot('order_index')->orderByPivot('order_index');
    }

    public function assignedStudents(): BelongsToMany
    {
        return $this->belongsToMany(
            Profile::class,
            'assignment_students',
            'assignment_id',
            'student_id'
        );
    }
}
