<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TutorMessage extends Model
{
    use HasUuids;

    protected $table = 'tutor_messages';

    public const UPDATED_AT = null;

    protected $fillable = [
        'session_id',
        'sender',
        'content',
        'hint_level',
        'code_snapshot',
        'error_context',
        'helpful',
    ];

    protected function casts(): array
    {
        return [
            'hint_level' => 'integer',
            'helpful' => 'boolean',
        ];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(TutorSession::class, 'session_id');
    }
}
