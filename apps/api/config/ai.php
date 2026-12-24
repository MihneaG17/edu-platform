<?php

return [
    'provider' => env('AI_PROVIDER', 'gemini'),

    'gemini' => [
        'api_key' => env('GEMINI_API_KEY', ''),
        'model' => env('GEMINI_TUTOR_MODEL', 'gemini-3.5-flash-lite'),
        'embedding_model' => env('GEMINI_EMBEDDING_MODEL', 'gemini-embedding-001'),
        'base_url' => env('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta'),
    ],

    'openai' => [
        'api_key' => env('OPENAI_API_KEY', ''),
        'model' => env('OPENAI_TUTOR_MODEL', 'gpt-4o-mini'),
        'embedding_model' => env('OPENAI_EMBEDDING_MODEL', 'text-embedding-3-small'),
        'base_url' => env('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
    ],

    'tutor' => [
        'timeout_seconds' => (int) env('AI_TUTOR_TIMEOUT', 30),
        'max_history_messages' => 10,
        'max_code_chars' => 8000,
        'max_error_chars' => 2000,
        'max_message_chars' => 2000,
        'max_rag_chunks' => 3,
    ],

    'analysis' => [
        'timeout_seconds' => (int) env('AI_ANALYSIS_TIMEOUT', 45),
        'max_code_chars' => 8000,
        'max_tutor_messages' => 20,
        'failed_attempts_threshold' => 3,
    ],

    'quiz' => [
        'timeout_seconds' => (int) env('AI_QUIZ_TIMEOUT', 45),
        'questions_count' => 5,
        'lookback_days' => 14,
        'verify_code_trace_in_sandbox' => (bool) env('AI_QUIZ_VERIFY_SANDBOX', true),
        'xp_per_correct' => 10,
        'xp_completion_bonus' => 20,
        'xp_perfect_bonus' => 10,
    ],
];
