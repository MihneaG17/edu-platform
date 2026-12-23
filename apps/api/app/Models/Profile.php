<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Profile extends Model
{
    protected $table = 'profiles';
    protected $keyType = 'string';
    public $incrementing = false;
    public const UPDATED_AT = null;

    protected $fillable = [
        'first_name',
        'last_name',
        'bio',
        'school',
        'grade_level',
        'preferred_language',
        'github_url',
    ];

    public function taughtClassrooms(): HasMany
    {
        return $this->hasMany(Classroom::class, 'teacher_id');
    }

    public function enrolledClassrooms(): BelongsToMany
    {
        return $this->belongsToMany(
            Classroom::class,
            'classroom_students',
            'student_id',
            'classroom_id'
        )->withPivot('joined_at');
    }

    public function dailyQuizzes(): HasMany
    {
        return $this->hasMany(DailyQuiz::class, 'student_id')->orderByDesc('quiz_date');
    }
}