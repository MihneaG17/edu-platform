<?php

namespace App\Jobs;

use App\Models\AiSessionAnalysis;
use App\Models\Submission;
use App\Models\TutorMessage;
use App\Models\TutorSession;
use App\Services\SessionAnalysisService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;
use Throwable;

class AnalyzeSubmissionSessionJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    /**
     * Exponential-style retry backoff in seconds.
     *
     * @var array<int, int>
     */
    public array $backoff = [10, 30, 60];

    public int $timeout = 60;

    public function __construct(
        public readonly string $submissionId
    ) {}

    public function handle(SessionAnalysisService $analysisService): void
    {
        /** @var Submission|null $submission */
        $submission = Submission::query()
            ->with('problem')
            ->find($this->submissionId);

        if (! $submission || ! $submission->problem) {
            Log::warning('AnalyzeSubmissionSessionJob: submission or problem not found', [
                'submission_id' => $this->submissionId,
            ]);

            return;
        }

        $tutorMessages = $this->resolveTutorMessages($submission);

        $result = $analysisService->analyze(
            submission: $submission,
            problem: $submission->problem,
            tutorMessages: $tutorMessages
        );

        AiSessionAnalysis::query()->updateOrCreate(
            ['submission_id' => $submission->id],
            [
                'status' => 'completed',
                'teacher_summary' => $result['teacher_summary'],
                'weaknesses' => $result['weaknesses'],
                'independence_level' => $result['independence_level'],
                'self_correction_observed' => $result['self_correction_observed'],
                'error_pattern' => $result['error_pattern'],
                'recommended_focus' => $result['recommended_focus'],
            ]
        );
    }

    public function failed(?Throwable $exception): void
    {
        Log::error('AnalyzeSubmissionSessionJob failed permanently', [
            'submission_id' => $this->submissionId,
            'error' => $exception?->getMessage(),
        ]);

        AiSessionAnalysis::query()->updateOrCreate(
            ['submission_id' => $this->submissionId],
            [
                'status' => 'failed',
            ]
        );
    }

    /**
     * @return Collection<int, TutorMessage>
     */
    private function resolveTutorMessages(Submission $submission): Collection
    {
        $tutorSessionId = data_get($submission->telemetry, 'tutor_session_id');
        /** @var TutorSession|null $session */
        $session = null;

        if (is_string($tutorSessionId) && $tutorSessionId !== '') {
            $session = TutorSession::query()
                ->with('messages')
                ->where('id', $tutorSessionId)
                ->where('student_id', $submission->student_id)
                ->first();
        }

        if (! $session) {
            $session = TutorSession::query()
                ->with('messages')
                ->where('problem_id', $submission->problem_id)
                ->where('student_id', $submission->student_id)
                ->orderByDesc('created_at')
                ->first();
        }

        /** @var Collection<int, TutorMessage> $messages */
        $messages = $session ? $session->messages : collect();

        return $messages;
    }
}
