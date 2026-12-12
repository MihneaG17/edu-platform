<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TestCase extends Model
{
    use HasUuids;

    protected $table = 'test_cases';

    public $timestamps = false;

    protected $fillable = [
        'problem_id',
        'input_data',
        'expected_output',
        'is_hidden',
        'points_weight',
    ];

    protected function casts(): array
    {
        return [
            'is_hidden' => 'boolean',
            'points_weight' => 'integer',
        ];
    }

    public function problem(): BelongsTo
    {
        return $this->belongsTo(Problem::class, 'problem_id');
    }
}