<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Classroom extends Model
{
    use HasUuids;

    protected $table = 'classrooms';

    public const UPDATED_AT = null;

    protected $fillable = [
        'teacher_id',
        'name',
        'invite_code',
    ];

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Profile::class, 'teacher_id');
    }

    public function students(): BelongsToMany
    {
        return $this->belongsToMany(
            Profile::class,
            'classroom_students',
            'classroom_id',
            'student_id'
        )->withPivot('joined_at');
    }

    public function problems(): HasMany
    {
        return $this->hasMany(Problem::class, 'classroom_id');
    }

    public function materials(): HasMany
    {
        return $this->hasMany(ClassroomMaterial::class, 'classroom_id')->orderByDesc('created_at');
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(Assignment::class, 'classroom_id')->orderByDesc('created_at');
    }
}
