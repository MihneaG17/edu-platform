<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class QuizQuestion extends Model
{
    use HasUuids;

    public const TYPE_MULTIPLE_CHOICE = 'multiple_choice';
    public const TYPE_CODE_TRACE = 'code_trace';
    public const TYPE_FIND_BUG = 'find_bug';

    /**
     * @var array<int, string>
     */
    public const VALID_TYPES = [
        self::TYPE_MULTIPLE_CHOICE,
        self::TYPE_CODE_TRACE,
        self::TYPE_FIND_BUG,
    ];

    protected $table = 'quiz_questions';

    public $timestamps = false;

    protected $fillable = [
        'quiz_id',
        'order_index',
        'concept_tag',
        'question_type',
        'question_text',
        'code_snippet',
        'options',
        'correct_index',
        'explanation',
        'student_answer_index',
        'answered_at',
    ];

    /**
     * Defense-in-depth: never accidentally leak answer keys via default serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'correct_index',
        'explanation',
    ];

    protected function casts(): array
    {
        return [
            'order_index' => 'integer',
            'options' => 'array',
            'correct_index' => 'integer',
            'student_answer_index' => 'integer',
            'answered_at' => 'datetime',
        ];
    }

    public function quiz(): BelongsTo
    {
        return $this->belongsTo(DailyQuiz::class, 'quiz_id');
    }

    public function isAnswered(): bool
    {
        return $this->student_answer_index !== null;
    }

    public function isCorrect(): ?bool
    {
        if (! $this->isAnswered()) {
            return null;
        }

        return $this->student_answer_index === $this->correct_index;
    }

    /**
     * Serialize the question safely for the student mobile client.
     * Masks `correct_index` and `explanation` until the student submits an answer.
     *
     * @return array<string, mixed>
     */
    public function toStudentArray(): array
    {
        $answered = $this->isAnswered();

        $payload = [
            'id' => $this->id,
            'quiz_id' => $this->quiz_id,
            'order_index' => $this->order_index,
            'concept_tag' => $this->concept_tag,
            'question_type' => $this->question_type,
            'question_text' => $this->question_text,
            'code_snippet' => $this->code_snippet,
            'options' => is_array($this->options) ? array_values($this->options) : [],
            'student_answer_index' => $this->student_answer_index,
            'answered_at' => $this->answered_at?->toIso8601String(),
            'is_answered' => $answered,
        ];

        if ($answered) {
            $payload['correct_index'] = $this->correct_index;
            $payload['explanation'] = $this->explanation;
            $payload['is_correct'] = $this->isCorrect();
        }

        return $payload;
    }
}
