<?php

namespace Database\Seeders;

use App\Models\AiSessionAnalysis;
use App\Models\Classroom;
use App\Models\ClassroomMaterial;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use App\Models\TutorMessage;
use App\Models\TutorSession;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DemoClassroomSeeder extends Seeder
{
    private const MAIN_INVITE_CODE = 'DEMO10';
    private const SECONDARY_INVITE_CODE = 'BAC11B';

    /**
     * Seed realistic Romanian classroom data: teacher, 12 synthetic students,
     * 5 algorithmic problems with public/hidden tests, study materials,
     * 40+ submissions with rich telemetry, Socratic tutor conversations,
     * and completed AI session analyses for the Teacher Analytics Dashboard.
     */
    public function run(): void
    {
        if (Classroom::query()->where('invite_code', self::MAIN_INVITE_CODE)->exists()) {
            $this->command?->info('DemoClassroomSeeder: clasa demo (DEMO10) există deja. Se omite re-popularea.');

            return;
        }

        DB::transaction(function (): void {
            $teacher = $this->resolveOrCreateTeacher();
            $students = $this->createSyntheticStudents();

            // Optionally attach existing student account(s) so student view also has demo data
            $existingStudents = Profile::query()
                ->where('role', 'student')
                ->whereNotIn('id', array_column($students, 'id'))
                ->get();

            // 1. Main Classroom (Algoritmica - Clasa a X-a A)
            $classroom = Classroom::query()->create([
                'teacher_id' => $teacher->id,
                'name' => 'Algoritmică & Structuri de Date — Clasa a X-a A',
                'invite_code' => self::MAIN_INVITE_CODE,
            ]);

            $allStudentIds = array_merge(
                array_column($students, 'id'),
                $existingStudents->pluck('id')->all()
            );
            $classroom->students()->syncWithoutDetaching($allStudentIds);

            $this->seedMaterials($classroom);
            $problems = $this->seedMainProblems($classroom);
            $this->seedStudentActivity($problems, $students);

            // 2. Secondary Classroom (so Dashboard shows multiple realistic classrooms)
            if (! Classroom::query()->where('invite_code', self::SECONDARY_INVITE_CODE)->exists()) {
                $secondary = Classroom::query()->create([
                    'teacher_id' => $teacher->id,
                    'name' => 'Pregătire Bacalaureat — Clasa a XI-a B',
                    'invite_code' => self::SECONDARY_INVITE_CODE,
                ]);

                $secondaryStudents = array_slice($students, 0, 5);
                $secondary->students()->syncWithoutDetaching(array_column($secondaryStudents, 'id'));

                $bacProblem = $secondary->problems()->create([
                    'name' => 'Șirul lui Fibonacci (termenul N)',
                    'description' => "Se citește un număr natural N (1 ≤ N ≤ 45). Să se afișeze al N-lea termen al șirului lui Fibonacci (F1 = 1, F2 = 1).\n\nExemplu: pentru N = 6 se afișează 8.",
                    'difficulty' => 'easy',
                    'time_limit_ms' => 1000,
                    'memory_limit_mb' => 64,
                    'concept_tags' => ['bucle', 'algoritmi_elementari', 'tipuri_date_overflow'],
                ]);

                $bacProblem->testCases()->createMany([
                    ['input_data' => '6', 'expected_output' => '8', 'is_hidden' => false, 'points_weight' => 30],
                    ['input_data' => '1', 'expected_output' => '1', 'is_hidden' => false, 'points_weight' => 20],
                    ['input_data' => '10', 'expected_output' => '55', 'is_hidden' => true, 'points_weight' => 25],
                    ['input_data' => '45', 'expected_output' => '1134903170', 'is_hidden' => true, 'points_weight' => 25],
                ]);

                foreach (array_slice($secondaryStudents, 0, 3) as $idx => $st) {
                    $sub = $this->createSubmissionRecord(
                        problemId: $bacProblem->id,
                        studentId: $st['id'],
                        sourceCode: "#include <iostream>\nusing namespace std;\nint main() {\n    int n; cin >> n;\n    long long a = 1, b = 1;\n    for (int i = 3; i <= n; i++) { long long c = a + b; a = b; b = c; }\n    cout << (n <= 2 ? 1 : b);\n    return 0;\n}",
                        status: 'accepted',
                        score: 100,
                        execMs: 11 + $idx,
                        telemetry: [
                            'session_started_at' => now()->subDays(1)->toIso8601String(),
                            'session_duration_sec' => 140 + ($idx * 35),
                            'active_typing_sec' => 105 + ($idx * 20),
                            'pause_events' => [],
                            'max_pause_sec' => 12,
                            'total_pause_sec' => 12,
                            'run_attempts' => 1,
                            'submit_attempts' => 1,
                            'error_counts' => ['compilation_error' => 0, 'wrong_answer' => 0, 'runtime_error' => 0, 'time_limit_exceeded' => 0],
                            'error_timeline' => [['at_sec' => 140 + ($idx * 35), 'type' => 'accepted', 'passed' => 4, 'total' => 4]],
                            'paste_events_count' => 0,
                            'tutor_session_id' => null,
                            'tutor_messages_count' => 0,
                            'max_hint_level_used' => 0,
                            'code_length' => 210,
                        ],
                        createdAt: now()->subHours(20 - $idx)
                    );

                    AiSessionAnalysis::query()->create([
                        'submission_id' => $sub->id,
                        'status' => 'completed',
                        'teacher_summary' => 'Rezolvare iterativă eficientă O(n) din prima încercare, tratând corect și cazurile N=1 și N=2.',
                        'weaknesses' => [],
                        'independence_level' => 'high',
                        'self_correction_observed' => false,
                        'error_pattern' => 'none',
                        'recommended_focus' => 'Elevul stăpânește iterarea Fibonacci; poate trece la variante cu memoizare.',
                    ]);
                }
            }

            $this->command?->info('DemoClassroomSeeder: datele demo au fost populate cu succes (cod clasă: DEMO10, BAC11B).');
        });
    }

    private function resolveOrCreateTeacher(): Profile
    {
        $existingTeacher = Profile::query()->where('role', 'teacher')->first();
        if ($existingTeacher) {
            return $existingTeacher;
        }

        $teacherId = '00000000-0000-4000-8000-000000000001';
        $this->ensureSupabaseUserAndProfile(
            id: $teacherId,
            email: 'prof.demo@educode.ro',
            firstName: 'Alexandru',
            lastName: 'Marin',
            role: 'teacher',
            xpPoints: 0,
            currentStreak: 0
        );

        return Profile::query()->findOrFail($teacherId);
    }

    /**
     * @return array<int, array{id: string, first_name: string, last_name: string, email: string, tier: string}>
     */
    private function createSyntheticStudents(): array
    {
        $definitions = [
            ['id' => '00000000-0000-4000-8000-000000000101', 'first' => 'Ana', 'last' => 'Popescu', 'email' => 'ana.popescu@demo.educode.ro', 'tier' => 'top', 'xp' => 450, 'streak' => 6],
            ['id' => '00000000-0000-4000-8000-000000000102', 'first' => 'Matei', 'last' => 'Ionescu', 'email' => 'matei.ionescu@demo.educode.ro', 'tier' => 'top', 'xp' => 400, 'streak' => 5],
            ['id' => '00000000-0000-4000-8000-000000000103', 'first' => 'Elena', 'last' => 'Dumitru', 'email' => 'elena.dumitru@demo.educode.ro', 'tier' => 'top', 'xp' => 350, 'streak' => 4],
            ['id' => '00000000-0000-4000-8000-000000000104', 'first' => 'Ștefan', 'last' => 'Georgescu', 'email' => 'stefan.georgescu@demo.educode.ro', 'tier' => 'mid', 'xp' => 250, 'streak' => 3],
            ['id' => '00000000-0000-4000-8000-000000000105', 'first' => 'Ioana', 'last' => 'Stan', 'email' => 'ioana.stan@demo.educode.ro', 'tier' => 'mid', 'xp' => 250, 'streak' => 3],
            ['id' => '00000000-0000-4000-8000-000000000106', 'first' => 'Vlad', 'last' => 'Stoica', 'email' => 'vlad.stoica@demo.educode.ro', 'tier' => 'mid', 'xp' => 200, 'streak' => 2],
            ['id' => '00000000-0000-4000-8000-000000000107', 'first' => 'Maria', 'last' => 'Radu', 'email' => 'maria.radu@demo.educode.ro', 'tier' => 'mid', 'xp' => 200, 'streak' => 2],
            ['id' => '00000000-0000-4000-8000-000000000108', 'first' => 'Andrei', 'last' => 'Florea', 'email' => 'andrei.florea@demo.educode.ro', 'tier' => 'mid', 'xp' => 150, 'streak' => 1],
            ['id' => '00000000-0000-4000-8000-000000000109', 'first' => 'Teodora', 'last' => 'Munteanu', 'email' => 'teodora.munteanu@demo.educode.ro', 'tier' => 'risk', 'xp' => 50, 'streak' => 1],
            ['id' => '00000000-0000-4000-8000-000000000110', 'first' => 'Rareș', 'last' => 'Tudor', 'email' => 'rares.tudor@demo.educode.ro', 'tier' => 'risk', 'xp' => 50, 'streak' => 0],
            ['id' => '00000000-0000-4000-8000-000000000111', 'first' => 'Bianca', 'last' => 'Cristea', 'email' => 'bianca.cristea@demo.educode.ro', 'tier' => 'risk', 'xp' => 0, 'streak' => 0],
            ['id' => '00000000-0000-4000-8000-000000000112', 'first' => 'David', 'last' => 'Moldovan', 'email' => 'david.moldovan@demo.educode.ro', 'tier' => 'risk', 'xp' => 0, 'streak' => 0],
        ];

        $students = [];
        foreach ($definitions as $def) {
            $this->ensureSupabaseUserAndProfile(
                id: $def['id'],
                email: $def['email'],
                firstName: $def['first'],
                lastName: $def['last'],
                role: 'student',
                xpPoints: $def['xp'],
                currentStreak: $def['streak']
            );

            $students[] = [
                'id' => $def['id'],
                'first_name' => $def['first'],
                'last_name' => $def['last'],
                'email' => $def['email'],
                'tier' => $def['tier'],
            ];
        }

        return $students;
    }

    private function ensureSupabaseUserAndProfile(
        string $id,
        string $email,
        string $firstName,
        string $lastName,
        string $role,
        int $xpPoints,
        int $currentStreak
    ): void {
        if (Profile::query()->where('id', $id)->exists() || Profile::query()->where('email', $email)->exists()) {
            return;
        }

        if (DB::getDriverName() === 'pgsql') {
            $now = now()->toDateTimeString();
            $passwordHash = password_hash('Demo1234!', PASSWORD_BCRYPT);
            $rawMeta = json_encode([
                'first_name' => $firstName,
                'last_name' => $lastName,
                'role' => $role,
            ], JSON_UNESCAPED_UNICODE);

            DB::statement(
                <<<'SQL'
                INSERT INTO auth.users (
                    instance_id, id, aud, role, email, encrypted_password,
                    email_confirmed_at, confirmation_token, recovery_token,
                    email_change_token_new, email_change,
                    raw_app_meta_data, raw_user_meta_data,
                    created_at, updated_at
                )
                VALUES (
                    '00000000-0000-0000-0000-000000000000', ?, 'authenticated', 'authenticated', ?, ?,
                    ?, '', '', '', '',
                    '{"provider":"email","providers":["email"]}'::jsonb, ?::jsonb,
                    ?, ?
                )
                ON CONFLICT (id) DO NOTHING
                SQL,
                [$id, $email, $passwordHash, $now, $rawMeta, $now, $now]
            );

            DB::table('profiles')
                ->where('id', $id)
                ->update([
                    'first_name' => $firstName,
                    'last_name' => $lastName,
                    'role' => $role,
                    'xp_points' => $xpPoints,
                    'current_streak' => $currentStreak,
                ]);
        } else {
            DB::table('profiles')->insert([
                'id' => $id,
                'first_name' => $firstName,
                'last_name' => $lastName,
                'email' => $email,
                'role' => $role,
                'xp_points' => $xpPoints,
                'current_streak' => $currentStreak,
                'created_at' => now(),
            ]);
        }
    }

    private function seedMaterials(Classroom $classroom): void
    {
        ClassroomMaterial::query()->create([
            'classroom_id' => $classroom->id,
            'title' => 'Inițializarea extremelor și condiții limită pe vectori',
            'content_text' => "Când căutăm maximul sau minimul într-un vector ce poate conține numere negative, NU inițializăm `maxim = 0`.\nInițializăm `maxim = v[0]` (primul element citit) sau folosim `INT_MIN` din `<climits>`.\nAtenție la indexare: pentru `0..n-1`, condiția corectă este `i < n`, nu `i <= n` (evităm accesul în afara tabloului).",
        ]);

        ClassroomMaterial::query()->create([
            'classroom_id' => $classroom->id,
            'title' => 'Complexitatea algoritmilor: Primalitate O(√n) și Căutare Binară O(log n)',
            'content_text' => "Pentru a testa dacă un număr `n` este prim, nu este necesar să parcurgem divizorii până la `n-1` (O(n) -> Time Limit Exceeded pe numere mari).\nTestăm doar `d * d <= n` (echivalent cu `d <= sqrt(n)`), tratând separat cazurile `n < 2` și `n == 2`.\nLa căutarea binară, folosim `mid = st + (dr - st) / 2` pentru a preveni overflow-ul și actualizăm `st = mid + 1` sau `dr = mid - 1` pentru a evita buclele infinite.",
        ]);
    }

    /**
     * @return array<string, Problem>
     */
    private function seedMainProblems(Classroom $classroom): array
    {
        $p1 = $classroom->problems()->create([
            'name' => 'Suma elementelor pare',
            'description' => "Se citește un număr natural N (1 ≤ N ≤ 1000) și apoi N numere întregi.\nSă se afișeze suma numerelor pare din șir.\n\nDate de intrare: pe prima linie N, pe a doua linie N numere întregi.\nDate de ieșire: un singur număr întreg reprezentând suma elementelor pare.",
            'difficulty' => 'easy',
            'time_limit_ms' => 1000,
            'memory_limit_mb' => 64,
            'concept_tags' => ['vectori', 'paritate', 'citire_afisare'],
        ]);
        $p1->testCases()->createMany([
            ['input_data' => "5\n1 2 3 4 5", 'expected_output' => '6', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => "3\n7 9 11", 'expected_output' => '0', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => "4\n-4 3 -2 8", 'expected_output' => '2', 'is_hidden' => true, 'points_weight' => 25],
            ['input_data' => "1\n0", 'expected_output' => '0', 'is_hidden' => true, 'points_weight' => 25],
        ]);

        $p2 = $classroom->problems()->create([
            'name' => 'Maximul și prima poziție',
            'description' => "Se citește un șir de N numere întregi (1 ≤ N ≤ 1000, valori între -10^9 și 10^9).\nSă se determine valoarea maximă și prima poziție (indexare de la 1) pe care apare aceasta.\n\nDate de ieșire: cele două valori separate printr-un spațiu.",
            'difficulty' => 'easy',
            'time_limit_ms' => 1000,
            'memory_limit_mb' => 64,
            'concept_tags' => ['vectori', 'conditii_limita', 'initializare_variabile'],
        ]);
        $p2->testCases()->createMany([
            ['input_data' => "5\n3 9 2 9 4", 'expected_output' => '9 2', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => "4\n-10 -3 -7 -3", 'expected_output' => '-3 2', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => "1\n-1000000000", 'expected_output' => '-1000000000 1', 'is_hidden' => true, 'points_weight' => 25],
            ['input_data' => "6\n5 5 5 5 5 5", 'expected_output' => '5 1', 'is_hidden' => true, 'points_weight' => 25],
        ]);

        $p3 = $classroom->problems()->create([
            'name' => 'Verificare număr prim (eficient)',
            'description' => "Se citește un număr natural N (0 ≤ N ≤ 2 * 10^9). Să se afișeze `DA` dacă N este număr prim, respectiv `NU` în caz contrar.\n\nAtenție la limita de timp pentru numere mari (complexitate O(√N)).",
            'difficulty' => 'medium',
            'time_limit_ms' => 500,
            'memory_limit_mb' => 64,
            'concept_tags' => ['divizibilitate', 'complexitate_timp', 'conditii_limita'],
        ]);
        $p3->testCases()->createMany([
            ['input_data' => '17', 'expected_output' => 'DA', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => '1', 'expected_output' => 'NU', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => '2', 'expected_output' => 'DA', 'is_hidden' => true, 'points_weight' => 25],
            ['input_data' => '1000000007', 'expected_output' => 'DA', 'is_hidden' => true, 'points_weight' => 25],
        ]);

        $p4 = $classroom->problems()->create([
            'name' => 'Căutare binară în vector sortat',
            'description' => "Se dă un vector sortat crescător cu N elemente (1 ≤ N ≤ 100.000) și o valoare X.\nSă se afișeze poziția (indexare de la 0) pe care apare X în vector, sau `-1` dacă nu există.",
            'difficulty' => 'medium',
            'time_limit_ms' => 500,
            'memory_limit_mb' => 64,
            'concept_tags' => ['cautare_binara', 'logica_algoritmica', 'conditii_limita'],
        ]);
        $p4->testCases()->createMany([
            ['input_data' => "6 14\n2 5 8 14 19 25", 'expected_output' => '3', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => "4 10\n1 3 5 7", 'expected_output' => '-1', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => "1 42\n42", 'expected_output' => '0', 'is_hidden' => true, 'points_weight' => 25],
            ['input_data' => "5 1\n1 4 8 12 20", 'expected_output' => '0', 'is_hidden' => true, 'points_weight' => 25],
        ]);

        $p5 = $classroom->problems()->create([
            'name' => 'Subsecvența de sumă maximă',
            'description' => "Se dă un șir de N numere întregi (1 ≤ N ≤ 100.000, valori între -10^9 și 10^9).\nSă se determine suma maximă a unei subsecvențe nevide de elemente alăturate (algoritmul lui Kadane).\n\nAtenție la tipul de date (`long long`) pentru a evita depășirea pe `int`.",
            'difficulty' => 'hard',
            'time_limit_ms' => 1000,
            'memory_limit_mb' => 64,
            'concept_tags' => ['logica_algoritmica', 'tipuri_date_overflow', 'complexitate_timp'],
        ]);
        $p5->testCases()->createMany([
            ['input_data' => "7\n-2 1 -3 4 -1 2 1", 'expected_output' => '6', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => "4\n-5 -2 -9 -3", 'expected_output' => '-2', 'is_hidden' => false, 'points_weight' => 25],
            ['input_data' => "5\n1000000000 1000000000 1000000000 1000000000 1000000000", 'expected_output' => '5000000000', 'is_hidden' => true, 'points_weight' => 25],
            ['input_data' => "1\n-7", 'expected_output' => '-7', 'is_hidden' => true, 'points_weight' => 25],
        ]);

        return [
            'p1' => $p1,
            'p2' => $p2,
            'p3' => $p3,
            'p4' => $p4,
            'p5' => $p5,
        ];
    }

    /**
     * @param  array<string, Problem>  $problems
     * @param  array<int, array{id: string, first_name: string, last_name: string, email: string, tier: string}>  $students
     */
    private function seedStudentActivity(array $problems, array $students): void
    {
        $solP1 = "#include <iostream>\nusing namespace std;\nint main() {\n    int n, x; long long s = 0;\n    cin >> n;\n    for (int i = 0; i < n; i++) {\n        cin >> x;\n        if (x % 2 == 0) s += x;\n    }\n    cout << s;\n    return 0;\n}";
        $solP2 = "#include <iostream>\nusing namespace std;\nint main() {\n    int n, x, mx, pos = 1;\n    cin >> n >> mx;\n    for (int i = 2; i <= n; i++) {\n        cin >> x;\n        if (x > mx) { mx = x; pos = i; }\n    }\n    cout << mx << \" \" << pos;\n    return 0;\n}";
        $bugP2InitZero = "#include <iostream>\nusing namespace std;\nint main() {\n    int n, x, mx = 0, pos = 1;\n    cin >> n;\n    for (int i = 1; i <= n; i++) {\n        cin >> x;\n        if (x > mx) { mx = x; pos = i; }\n    }\n    cout << mx << \" \" << pos;\n    return 0;\n}";
        $solP3 = "#include <iostream>\nusing namespace std;\nint main() {\n    long long n; cin >> n;\n    if (n < 2) { cout << \"NU\"; return 0; }\n    for (long long d = 2; d * d <= n; d++) {\n        if (n % d == 0) { cout << \"NU\"; return 0; }\n    }\n    cout << \"DA\";\n    return 0;\n}";
        $bugP3Tle = "#include <iostream>\nusing namespace std;\nint main() {\n    long long n; cin >> n;\n    if (n < 2) { cout << \"NU\"; return 0; }\n    for (long long d = 2; d < n; d++) {\n        if (n % d == 0) { cout << \"NU\"; return 0; }\n    }\n    cout << \"DA\";\n    return 0;\n}";
        $solP4 = "#include <iostream>\n#include <vector>\nusing namespace std;\nint main() {\n    int n, x; cin >> n >> x;\n    vector<int> v(n);\n    for (int i = 0; i < n; i++) cin >> v[i];\n    int st = 0, dr = n - 1, ans = -1;\n    while (st <= dr) {\n        int mid = st + (dr - st) / 2;\n        if (v[mid] == x) { ans = mid; break; }\n        if (v[mid] < x) st = mid + 1;\n        else dr = mid - 1;\n    }\n    cout << ans;\n    return 0;\n}";
        $bugP4Loop = "#include <iostream>\n#include <vector>\nusing namespace std;\nint main() {\n    int n, x; cin >> n >> x;\n    vector<int> v(n);\n    for (int i = 0; i < n; i++) cin >> v[i];\n    int st = 0, dr = n - 1;\n    while (st < dr) {\n        int mid = (st + dr) / 2;\n        if (v[mid] == x) { cout << mid; return 0; }\n        if (v[mid] < x) st = mid;\n        else dr = mid;\n    }\n    cout << -1;\n    return 0;\n}";
        $solP5 = "#include <iostream>\n#include <algorithm>\nusing namespace std;\nint main() {\n    int n; long long x;\n    cin >> n >> x;\n    long long cur = x, best = x;\n    for (int i = 1; i < n; i++) {\n        cin >> x;\n        cur = max(x, cur + x);\n        best = max(best, cur);\n    }\n    cout << best;\n    return 0;\n}";
        $bugP5Overflow = "#include <iostream>\n#include <algorithm>\nusing namespace std;\nint main() {\n    int n, x; cin >> n >> x;\n    int cur = x, best = x;\n    for (int i = 1; i < n; i++) {\n        cin >> x;\n        cur = max(x, cur + x);\n        best = max(best, cur);\n    }\n    cout << best;\n    return 0;\n}";
        $bugSyntax = "#include <iostream>\nusing namespace std;\nint main() {\n    int n\n    cin >> n;\n    cout << n\n    return 0;\n}";

        foreach ($students as $idx => $st) {
            $minutesAgo = 300 - ($idx * 18);

            if ($st['tier'] === 'top') {
                // P1: clean accepted
                $s1 = $this->createSubmissionRecord(
                    $problems['p1']->id, $st['id'], $solP1, 'accepted', 100, 12 + $idx,
                    $this->makeTelemetry(95 + $idx * 10, 75, [], 1, ['accepted' => [4, 4]], null, 0, 0),
                    now()->subMinutes($minutesAgo)
                );
                AiSessionAnalysis::query()->create([
                    'submission_id' => $s1->id,
                    'status' => 'completed',
                    'teacher_summary' => "{$st['first_name']} a rezolvat problema rapid și curat din prima încercare, fără ajutorul Tutorului AI.",
                    'weaknesses' => [],
                    'independence_level' => 'high',
                    'self_correction_observed' => false,
                    'error_pattern' => 'none',
                    'recommended_focus' => 'Elevul stăpânește parcurgerile simple; poate aborda probleme de dificultate medie.',
                ]);

                // P2: clean accepted
                $this->createSubmissionRecord(
                    $problems['p2']->id, $st['id'], $solP2, 'accepted', 100, 14,
                    $this->makeTelemetry(130, 100, [], 1, ['accepted' => [4, 4]], null, 0, 0),
                    now()->subMinutes($minutesAgo - 5)
                );

                // P3: 1 TLE then accepted with 1 hint
                $this->createSubmissionRecord(
                    $problems['p3']->id, $st['id'], $bugP3Tle, 'time_limit_exceeded', 75, 505,
                    $this->makeTelemetry(140, 100, [['at_sec' => 90, 'duration_sec' => 25]], 1, ['time_limit_exceeded' => [3, 4]], null, 0, 0),
                    now()->subMinutes($minutesAgo - 12)
                );

                $tsP3 = $this->createTutorConversation(
                    $problems['p3']->id,
                    $st['id'],
                    'Testul 4 îmi dă Time Limit Exceeded. De ce nu e suficient să merg până la n-1?',
                    'Gândește-te la perechile de divizori ale lui `n`: dacă `n = d * k`, este posibil ca ambii factori să fie mai mari decât `√n`?',
                    1,
                    $bugP3Tle,
                    'Status evaluare: time_limit_exceeded (75/100p)',
                    true
                );

                $s3 = $this->createSubmissionRecord(
                    $problems['p3']->id, $st['id'], $solP3, 'accepted', 100, 16,
                    $this->makeTelemetry(210, 145, [['at_sec' => 90, 'duration_sec' => 25]], 2, ['time_limit_exceeded' => [3, 4], 'accepted' => [4, 4]], $tsP3->id, 1, 1),
                    now()->subMinutes($minutesAgo - 15)
                );
                $tsP3->update(['submission_id' => $s3->id]);

                AiSessionAnalysis::query()->create([
                    'submission_id' => $s3->id,
                    'status' => 'completed',
                    'teacher_summary' => "{$st['first_name']} a pornit cu o soluție O(n) care a depășit limita de timp, dar după un singur indiciu de nivel 1 a optimizat bucla la O(√n).",
                    'weaknesses' => ['complexitate_timp'],
                    'independence_level' => 'high',
                    'self_correction_observed' => true,
                    'error_pattern' => 'complexity',
                    'recommended_focus' => 'Consolidarea analizei complexității O(√n) înainte de implementare.',
                ]);

                // P4: accepted
                $this->createSubmissionRecord(
                    $problems['p4']->id, $st['id'], $solP4, 'accepted', 100, 18,
                    $this->makeTelemetry(240, 180, [], 1, ['accepted' => [4, 4]], null, 0, 0),
                    now()->subMinutes($minutesAgo - 22)
                );

                // P5: overflow then accepted (for first 2 top students) or pending for 3rd
                if ($idx < 2) {
                    $this->createSubmissionRecord(
                        $problems['p5']->id, $st['id'], $bugP5Overflow, 'wrong_answer', 75, 19,
                        $this->makeTelemetry(280, 200, [['at_sec' => 180, 'duration_sec' => 30]], 1, ['wrong_answer' => [3, 4]], null, 0, 0),
                        now()->subMinutes($minutesAgo - 30)
                    );
                    $s5 = $this->createSubmissionRecord(
                        $problems['p5']->id, $st['id'], $solP5, 'accepted', 100, 21,
                        $this->makeTelemetry(360, 250, [['at_sec' => 180, 'duration_sec' => 30]], 2, ['wrong_answer' => [3, 4], 'accepted' => [4, 4]], null, 0, 0),
                        now()->subMinutes($minutesAgo - 33)
                    );
                    AiSessionAnalysis::query()->create([
                        'submission_id' => $s5->id,
                        'status' => 'completed',
                        'teacher_summary' => 'Algoritmul Kadane implementat corect, cu auto-corectare rapidă a tipului de date din `int` în `long long` pentru testul cu valori mari.',
                        'weaknesses' => ['tipuri_date_overflow'],
                        'independence_level' => 'high',
                        'self_correction_observed' => true,
                        'error_pattern' => 'logic_edge_cases',
                        'recommended_focus' => 'Verificarea restricțiilor din enunț (10^9) pentru alegerea `long long`.',
                    ]);
                } else {
                    $s5Pending = $this->createSubmissionRecord(
                        $problems['p5']->id, $st['id'], $bugP5Overflow, 'wrong_answer', 75, 22,
                        $this->makeTelemetry(310, 210, [['at_sec' => 200, 'duration_sec' => 45]], 3, ['wrong_answer' => [3, 4]], null, 0, 0),
                        now()->subMinutes(10)
                    );
                    AiSessionAnalysis::query()->create([
                        'submission_id' => $s5Pending->id,
                        'status' => 'pending',
                        'weaknesses' => [],
                    ]);
                }
            } elseif ($st['tier'] === 'mid') {
                // P1: accepted
                $this->createSubmissionRecord(
                    $problems['p1']->id, $st['id'], $solP1, 'accepted', 100, 15,
                    $this->makeTelemetry(160, 110, [['at_sec' => 80, 'duration_sec' => 22]], 1, ['accepted' => [4, 4]], null, 0, 0),
                    now()->subMinutes($minutesAgo)
                );

                // P2: fails negative test (mx = 0), uses tutor level 2, then accepted!
                $this->createSubmissionRecord(
                    $problems['p2']->id, $st['id'], $bugP2InitZero, 'wrong_answer', 50, 13,
                    $this->makeTelemetry(190, 120, [['at_sec' => 110, 'duration_sec' => 38]], 1, ['wrong_answer' => [2, 4]], null, 0, 0),
                    now()->subMinutes($minutesAgo - 8)
                );

                $tsP2 = $this->createTutorConversation(
                    $problems['p2']->id,
                    $st['id'],
                    'Trec doar primele 2 exemple, dar la testul cu numere negative îmi afișează 0.',
                    'Uită-te la linia unde ai declarat `mx = 0`. Dacă toate numerele din șir sunt negative (ex: `-10, -3, -7`), va fi vreodată `x > mx` adevărat?',
                    2,
                    $bugP2InitZero,
                    'Test #2 (Public): wrong_answer | Input: 4\n-10 -3 -7 -3 | Output așteptat: -3 2 | Output produs: 0 1',
                    true
                );

                $s2 = $this->createSubmissionRecord(
                    $problems['p2']->id, $st['id'], $solP2, 'accepted', 100, 14,
                    $this->makeTelemetry(290, 185, [['at_sec' => 110, 'duration_sec' => 38], ['at_sec' => 220, 'duration_sec' => 28]], 2, ['wrong_answer' => [2, 4], 'accepted' => [4, 4]], $tsP2->id, 1, 2),
                    now()->subMinutes($minutesAgo - 14)
                );
                $tsP2->update(['submission_id' => $s2->id]);

                AiSessionAnalysis::query()->create([
                    'submission_id' => $s2->id,
                    'status' => 'completed',
                    'teacher_summary' => "{$st['first_name']} a inițializat inițial maximul cu 0, eșuând pe șirurile cu numere negative, dar a înțeles eroarea după indiciul localizat și s-a corectat.",
                    'weaknesses' => ['initializare_variabile', 'conditii_limita'],
                    'independence_level' => 'medium',
                    'self_correction_observed' => true,
                    'error_pattern' => 'logic_edge_cases',
                    'recommended_focus' => 'Insistarea pe inițializarea extremelor cu primul element din șir.',
                ]);

                // P3: either accepted or TLE
                if ($idx % 2 === 0) {
                    $s3 = $this->createSubmissionRecord(
                        $problems['p3']->id, $st['id'], $solP3, 'accepted', 100, 18,
                        $this->makeTelemetry(260, 175, [['at_sec' => 140, 'duration_sec' => 32]], 2, ['wrong_answer' => [3, 4], 'accepted' => [4, 4]], null, 0, 0),
                        now()->subMinutes($minutesAgo - 20)
                    );
                    AiSessionAnalysis::query()->create([
                        'submission_id' => $s3->id,
                        'status' => 'completed',
                        'teacher_summary' => 'Rezolvare corectă după tratarea cazului particular `n = 1` și `n = 2`.',
                        'weaknesses' => ['cazuri_particulare'],
                        'independence_level' => 'medium',
                        'self_correction_observed' => true,
                        'error_pattern' => 'logic_edge_cases',
                        'recommended_focus' => 'Verificarea sistematică a valorilor de frontieră (`0`, `1`, `2`).',
                    ]);
                } else {
                    $s3Tle = $this->createSubmissionRecord(
                        $problems['p3']->id, $st['id'], $bugP3Tle, 'time_limit_exceeded', 75, 510,
                        $this->makeTelemetry(340, 210, [['at_sec' => 190, 'duration_sec' => 54]], 3, ['time_limit_exceeded' => [3, 4]], null, 0, 0),
                        now()->subMinutes($minutesAgo - 20)
                    );
                    AiSessionAnalysis::query()->create([
                        'submission_id' => $s3Tle->id,
                        'status' => 'completed',
                        'teacher_summary' => 'Elevul a obținut 75p, însă algoritmul liniar O(n) depășește timpul pe testul cu `n = 10^9 + 7`.',
                        'weaknesses' => ['complexitate_timp'],
                        'independence_level' => 'medium',
                        'self_correction_observed' => false,
                        'error_pattern' => 'complexity',
                        'recommended_focus' => 'Recapitularea criteriului de oprire `d * d <= n` la testul de primalitate.',
                    ]);
                }

                // P4: infinite loop / TLE partial
                $s4 = $this->createSubmissionRecord(
                    $problems['p4']->id, $st['id'], $bugP4Loop, 'time_limit_exceeded', 25, 508,
                    $this->makeTelemetry(380, 220, [['at_sec' => 150, 'duration_sec' => 65]], 3, ['time_limit_exceeded' => [1, 4]], null, 0, 0),
                    now()->subMinutes($minutesAgo - 28)
                );
                AiSessionAnalysis::query()->create([
                    'submission_id' => $s4->id,
                    'status' => 'completed',
                    'teacher_summary' => "{$st['first_name']} a intrat în buclă infinită la căutarea binară deoarece a actualizat `st = mid` în loc de `st = mid + 1` și a folosit `while (st < dr)`.",
                    'weaknesses' => ['bucle_infinite', 'conditii_limita'],
                    'independence_level' => 'medium',
                    'self_correction_observed' => false,
                    'error_pattern' => 'logic_edge_cases',
                    'recommended_focus' => 'Explicarea invariantului `st <= dr` și a actualizării `mid ± 1` în căutarea binară.',
                ]);
            } else {
                // Risk tier students: multiple failures, compilation errors, low independence, some paste events
                $this->createSubmissionRecord(
                    $problems['p1']->id, $st['id'], $bugSyntax, 'compilation_error', 0, 0,
                    $this->makeTelemetry(180, 90, [['at_sec' => 60, 'duration_sec' => 48]], 1, ['compilation_error' => "expected ';' before 'cin'"], null, 0, 0),
                    now()->subMinutes($minutesAgo)
                );

                if ($idx % 2 === 0) {
                    // Accepted only after 3 attempts & Level 3 tutor help
                    $tsP1 = $this->createTutorConversation(
                        $problems['p1']->id,
                        $st['id'],
                        'Nu înțeleg eroarea de compilare și nici cum să adun doar numerele pare.',
                        '1. Pune `;` după declarația `int n;` și după `cout << n;`.\n2. Folosește o buclă de la `0` la `n - 1`: citești fiecare număr și verifici restul împărțirii la 2 (`x % 2 == 0`). Dacă este 0, îl adaugi la sumă.',
                        3,
                        $bugSyntax,
                        "Compilation Error:\nmain.cpp:5:5: error: expected ';' before 'cin'",
                        true
                    );

                    $s1Risk = $this->createSubmissionRecord(
                        $problems['p1']->id, $st['id'], $solP1, 'accepted', 100, 15,
                        $this->makeTelemetry(440, 210, [['at_sec' => 60, 'duration_sec' => 48], ['at_sec' => 250, 'duration_sec' => 75]], 3, ['compilation_error' => "expected ';' before 'cin'", 'accepted' => [4, 4]], $tsP1->id, 2, 3, $idx === 10 ? 1 : 0),
                        now()->subMinutes($minutesAgo - 10)
                    );
                    $tsP1->update(['submission_id' => $s1Risk->id]);

                    AiSessionAnalysis::query()->create([
                        'submission_id' => $s1Risk->id,
                        'status' => 'completed',
                        'teacher_summary' => "{$st['first_name']} a întâmpinat erori de sintaxă și pauze lungi (75s), finalizând problema doar cu ghidaj structurat de nivel 3 din partea Tutorului AI.",
                        'weaknesses' => ['sintaxa_cpp', 'citire_afisare'],
                        'independence_level' => 'low',
                        'self_correction_observed' => false,
                        'error_pattern' => 'syntax',
                        'recommended_focus' => 'Exerciții de bază pentru sintaxa instrucțiunilor și structura buclei `for`.',
                    ]);
                } else {
                    // Failed P1 after 3 attempts (0p)
                    $s1Fail = $this->createSubmissionRecord(
                        $problems['p1']->id, $st['id'], $bugSyntax, 'compilation_error', 0, 0,
                        $this->makeTelemetry(390, 140, [['at_sec' => 70, 'duration_sec' => 92]], 3, ['compilation_error' => "expected ';' before 'cin'"], null, 0, 0, 1),
                        now()->subMinutes($minutesAgo - 8)
                    );
                    AiSessionAnalysis::query()->create([
                        'submission_id' => $s1Fail->id,
                        'status' => 'completed',
                        'teacher_summary' => "{$st['first_name']} a rămas blocat(ă) în erori de compilare după 3 încercări consecutive, cu pauze lungi și un eveniment de paste mare detectat.",
                        'weaknesses' => ['sintaxa_cpp', 'citire_afisare'],
                        'independence_level' => 'low',
                        'self_correction_observed' => false,
                        'error_pattern' => 'syntax',
                        'recommended_focus' => 'Sesiune de remediere 1-la-1 pentru citirea erorilor de compilator.',
                    ]);
                }

                // P2: fails with mx = 0 and gives up after 3 attempts
                $tsP2Risk = $this->createTutorConversation(
                    $problems['p2']->id,
                    $st['id'],
                    'Dă-mi codul complet că nu înțeleg de ce pică testul 2.',
                    'Nu pot să îți scriu rezolvarea completă, dar hai să urmărim împreună: dacă șirul este `-10, -3, -7` și `mx` începe de la `0`, se va modifica `mx` vreodată?',
                    3,
                    $bugP2InitZero,
                    'Status evaluare: wrong_answer (50/100p)',
                    false
                );

                $s2Risk = $this->createSubmissionRecord(
                    $problems['p2']->id, $st['id'], $bugP2InitZero, 'wrong_answer', 50, 14,
                    $this->makeTelemetry(420, 170, [['at_sec' => 140, 'duration_sec' => 84]], 3, ['wrong_answer' => [2, 4]], $tsP2Risk->id, 2, 3),
                    now()->subMinutes($minutesAgo - 18)
                );
                $tsP2Risk->update(['submission_id' => $s2Risk->id]);

                AiSessionAnalysis::query()->create([
                    'submission_id' => $s2Risk->id,
                    'status' => 'completed',
                    'teacher_summary' => 'Elevul a rămas la 50p din cauza inițializării `mx = 0` și a cerut direct soluția de la Tutorul AI fără să aplice indiciul primit.',
                    'weaknesses' => ['initializare_variabile', 'conditii_limita'],
                    'independence_level' => 'low',
                    'self_correction_observed' => false,
                    'error_pattern' => 'logic_edge_cases',
                    'recommended_focus' => 'Exersarea urmăririi codului pas cu pas (dry-run) pe valori negative.',
                ]);

                // P4: partial / TLE for first 2 risk students
                if ($idx <= 9) {
                    $s4Risk = $this->createSubmissionRecord(
                        $problems['p4']->id, $st['id'], $bugP4Loop, 'time_limit_exceeded', 0, 505,
                        $this->makeTelemetry(350, 155, [['at_sec' => 120, 'duration_sec' => 70]], 3, ['time_limit_exceeded' => [0, 4]], null, 0, 0),
                        now()->subMinutes($minutesAgo - 26)
                    );
                    AiSessionAnalysis::query()->create([
                        'submission_id' => $s4Risk->id,
                        'status' => 'completed',
                        'teacher_summary' => 'Căutarea binară intră în buclă infinită pe toate cazurile din cauza condițiilor greșite de actualizare a capetelor intervalului.',
                        'weaknesses' => ['bucle_infinite', 'conditii_limita', 'logica_algoritmica'],
                        'independence_level' => 'low',
                        'self_correction_observed' => false,
                        'error_pattern' => 'logic_edge_cases',
                        'recommended_focus' => 'Desenarea pe tablă a intervalului `[st, dr]` și a cazului cu 1–2 elemente.',
                    ]);
                }
            }
        }
    }

    /**
     * @param  array<string, mixed>  $telemetry
     */
    private function createSubmissionRecord(
        string $problemId,
        string $studentId,
        string $sourceCode,
        string $status,
        int $score,
        int $execMs,
        array $telemetry,
        \Illuminate\Support\Carbon $createdAt
    ): Submission {
        $submission = new Submission([
            'problem_id' => $problemId,
            'student_id' => $studentId,
            'source_code' => $sourceCode,
            'coding_language' => 'cpp',
            'status' => $status,
            'score' => $score,
            'execution_time_ms' => $execMs,
            'memory_used_kb' => 1024,
            'telemetry' => $telemetry,
        ]);
        $submission->created_at = $createdAt;
        $submission->save();

        return $submission;
    }

    private function createTutorConversation(
        string $problemId,
        string $studentId,
        string $question,
        string $reply,
        int $hintLevel,
        string $codeSnapshot,
        string $errorContext,
        bool $helpful
    ): TutorSession {
        $session = TutorSession::query()->create([
            'problem_id' => $problemId,
            'student_id' => $studentId,
            'hints_given_count' => 1,
        ]);

        TutorMessage::query()->create([
            'session_id' => $session->id,
            'sender' => 'student',
            'content' => $question,
            'code_snapshot' => $codeSnapshot,
            'error_context' => $errorContext,
        ]);

        TutorMessage::query()->create([
            'session_id' => $session->id,
            'sender' => 'tutor',
            'content' => $reply,
            'hint_level' => $hintLevel,
            'helpful' => $helpful,
        ]);

        return $session;
    }

    /**
     * @param  array<int, array{at_sec: int, duration_sec: int}>  $pauses
     * @param  array<string, array{0: int, 1: int}|string>  $timelineEvents
     * @return array<string, mixed>
     */
    private function makeTelemetry(
        int $durationSec,
        int $activeTypingSec,
        array $pauses,
        int $submitAttempts,
        array $timelineEvents,
        ?string $tutorSessionId,
        int $tutorMessagesCount,
        int $maxHintLevel,
        int $pasteEventsCount = 0
    ): array {
        $maxPause = 0;
        $totalPause = 0;
        foreach ($pauses as $p) {
            $totalPause += $p['duration_sec'];
            $maxPause = max($maxPause, $p['duration_sec']);
        }

        $errorCounts = [
            'compilation_error' => 0,
            'wrong_answer' => 0,
            'runtime_error' => 0,
            'time_limit_exceeded' => 0,
        ];
        $timeline = [];
        $stepOffset = 0;

        foreach ($timelineEvents as $type => $detail) {
            $stepOffset += (int) floor($durationSec / max(1, count($timelineEvents)));
            if (array_key_exists($type, $errorCounts)) {
                $errorCounts[$type]++;
            }

            if (is_string($detail)) {
                $timeline[] = [
                    'at_sec' => $stepOffset,
                    'type' => $type,
                    'summary' => $detail,
                ];
            } else {
                $timeline[] = [
                    'at_sec' => $stepOffset,
                    'type' => $type,
                    'passed' => $detail[0],
                    'total' => $detail[1],
                ];
            }
        }

        return [
            'session_started_at' => now()->subMinutes(15)->toIso8601String(),
            'session_duration_sec' => $durationSec,
            'active_typing_sec' => $activeTypingSec,
            'pause_events' => $pauses,
            'max_pause_sec' => $maxPause,
            'total_pause_sec' => $totalPause,
            'run_attempts' => 0,
            'submit_attempts' => $submitAttempts,
            'error_counts' => $errorCounts,
            'error_timeline' => $timeline,
            'paste_events_count' => $pasteEventsCount,
            'tutor_session_id' => $tutorSessionId,
            'tutor_messages_count' => $tutorMessagesCount,
            'max_hint_level_used' => $maxHintLevel,
            'code_length' => 240,
        ];
    }
}
