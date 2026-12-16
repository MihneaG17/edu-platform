<?php

namespace Database\Seeders;

use App\Models\CurriculumChapter;
use App\Models\CurriculumGrade;
use App\Models\CurriculumLesson;
use App\Models\Problem;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class CurriculumSeeder extends Seeder
{
    public function run(): void
    {
        if (CurriculumGrade::query()->where('slug', 'clasa-9')->exists()) {
            $this->command?->info('CurriculumSeeder: catalogul public există deja. Se omite re-popularea.');

            return;
        }

        DB::transaction(function (): void {
            $catalog = [
                [
                    'slug' => 'clasa-9',
                    'title' => 'Clasa a IX-a',
                    'order' => 1,
                    'chapters' => [
                        [
                            'slug' => 'elemente-de-baza',
                            'title' => 'Elemente de bază ale limbajului',
                            'description' => 'Variabile, tipuri de date, operatori aritmetici și operații de citire/afișare.',
                            'order' => 1,
                            'lesson' => [
                                'slug' => 'variabile-si-operatii-io',
                                'title' => 'Variabile, operatori și citire/afișare (I/O)',
                                'tags' => ['citire_afisare', 'operatii_baza', 'tipuri_date_overflow'],
                                'markdown' => <<<'MD'
# Variabile, operatori și citire/afișare

Într-un program C++ (sau Python), datele de intrare se citesc de la tastatură (`cin` / `input()`), se prelucrează folosind variabile și operatori, apoi rezultatul se afișează (`cout` / `print()`).

## Tipuri de date esențiale în C++
- `int` — numere întregi între `-2 * 10^9` și `+2 * 10^9` (32 biți).
- `long long` — numere întregi mari până la `~9 * 10^18` (64 biți). Folosește-l mereu când produsul sau suma poate depăși `2 * 10^9`.
- `double` — numere reale (cu zecimale).

## Operatori frecvenți
- Împărțire întreagă: `a / b` (ex: `7 / 2 == 3`)
- Restul împărțirii (modulo): `a % b` (ex: `7 % 2 == 1`, ultima cifră este `n % 10`)

```cpp
#include <iostream>
using namespace std;

int main() {
    long long a, b;
    cin >> a >> b;
    cout << a + b;
    return 0;
}
```
MD,
                                'problems' => [
                                    [
                                        'name' => 'Suma și diferența a două numere',
                                        'description' => "Se citesc două numere întregi `a` și `b` (-10^9 ≤ a, b ≤ 10^9).\nAfișează pe o singură linie suma `a + b` și diferența `a - b`, separate printr-un spațiu.",
                                        'difficulty' => 'easy',
                                        'tags' => ['citire_afisare', 'tipuri_date_overflow'],
                                        'tests' => [
                                            ['2 3', '5 -1', false, 25],
                                            ['10 4', '14 6', false, 25],
                                            ['-5 -7', '-12 2', true, 25],
                                            ['1000000000 1000000000', '2000000000 0', true, 25],
                                        ],
                                    ],
                                    [
                                        'name' => 'Ultima cifră a sumei',
                                        'description' => "Se citesc două numere naturale `a` și `b` (0 ≤ a, b ≤ 10^9).\nSă se afișeze ultima cifră a sumei `a + b`.",
                                        'difficulty' => 'easy',
                                        'tags' => ['citire_afisare', 'operatii_baza'],
                                        'tests' => [
                                            ['12 19', '1', false, 25],
                                            ['25 35', '0', false, 25],
                                            ['0 7', '7', true, 25],
                                            ['999999999 8', '7', true, 25],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                        [
                            'slug' => 'structuri-repetitive',
                            'title' => 'Structuri repetitive și algoritmi elementari',
                            'description' => 'Bucle `for`/`while`, cifrele unui număr, divizibilitate și primalitate.',
                            'order' => 2,
                            'lesson' => [
                                'slug' => 'bucle-cifre-si-divizibilitate',
                                'title' => 'Prelucrarea cifrelor și divizibilitatea',
                                'tags' => ['bucle', 'divizibilitate', 'complexitate_timp'],
                                'markdown' => <<<'MD'
# Prelucrarea cifrelor și divizibilitatea

## Extragerea cifrelor unui număr natural
Atâta timp cât `n > 0`:
- Ultima cifră este `c = n % 10`.
- Eliminăm ultima cifră prin `n = n / 10`.

Atenție la cazul particular **`n == 0`** (bucla `while (n > 0)` nu se execută deloc!).

## Testul de primalitate eficient — O(√n)
Un număr `n` este prim dacă `n >= 2` și nu are niciun divizor propriu `d` cu `2 <= d * d <= n`:

```cpp
bool estePrim(long long n) {
    if (n < 2) return false;
    for (long long d = 2; d * d <= n; d++) {
        if (n % d == 0) return false;
    }
    return true;
}
```
MD,
                                'problems' => [
                                    [
                                        'name' => 'Suma cifrelor unui număr',
                                        'description' => "Se citește un număr natural `n` (0 ≤ n ≤ 10^18).\nSă se afișeze suma cifrelor sale.",
                                        'difficulty' => 'easy',
                                        'tags' => ['bucle', 'tipuri_date_overflow', 'cazuri_particulare'],
                                        'tests' => [
                                            ['1234', '10', false, 25],
                                            ['0', '0', false, 25],
                                            ['90909', '27', true, 25],
                                            ['1000000000000000000', '1', true, 25],
                                        ],
                                    ],
                                    [
                                        'name' => 'Oglinditul unui număr (Palindrom)',
                                        'description' => "Se citește un număr natural `n` (0 ≤ n ≤ 10^9).\nAfișează `DA` dacă `n` este palindrom (egal cu oglinditul său), respectiv `NU` altfel.",
                                        'difficulty' => 'easy',
                                        'tags' => ['bucle', 'cazuri_particulare'],
                                        'tests' => [
                                            ['12321', 'DA', false, 25],
                                            ['1234', 'NU', false, 25],
                                            ['0', 'DA', true, 25],
                                            ['1001', 'DA', true, 25],
                                        ],
                                    ],
                                    [
                                        'name' => 'Numărul de divizori',
                                        'description' => "Se citește un număr natural `n` (1 ≤ n ≤ 10^9).\nAfișează câți divizori naturali are `n` (inclusiv 1 și n). Atenție la complexitate: O(√n).",
                                        'difficulty' => 'medium',
                                        'tags' => ['divizibilitate', 'complexitate_timp', 'conditii_limita'],
                                        'tests' => [
                                            ['12', '6', false, 25],
                                            ['16', '5', false, 25],
                                            ['1', '1', true, 25],
                                            ['1000000007', '2', true, 25],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                        [
                            'slug' => 'tablouri-unidimensionale',
                            'title' => 'Tablouri unidimensionale (Vectori)',
                            'description' => 'Parcurgeri, determinarea extremelor, sortare și căutare binară.',
                            'order' => 3,
                            'lesson' => [
                                'slug' => 'vectori-extreme-si-cautare-binara',
                                'title' => 'Vectori: extreme, frecvențe și căutare binară',
                                'tags' => ['vectori', 'conditii_limita', 'initializare_variabile'],
                                'markdown' => <<<'MD'
# Tablouri unidimensionale (Vectori)

## Reguli de aur la lucrul cu vectori
1. **Indexare corectă:** pentru `0..n-1`, bucla este `for (int i = 0; i < n; i++)` (nu `i <= n`).
2. **Inițializarea maximului/minimului:** nu folosi `maxim = 0` dacă vectorul poate avea numere negative! Inițializează cu `v[0]`.
3. **Căutare binară (O(log n)):** funcționează doar pe vectori **sortați**. Folosește `while (st <= dr)` și `mid = st + (dr - st) / 2`, actualizând `st = mid + 1` sau `dr = mid - 1`.
MD,
                                'problems' => [
                                    [
                                        'name' => 'Minimul și maximul din vector',
                                        'description' => "Se citesc `N` (1 ≤ N ≤ 1000) și `N` numere întregi (între -10^9 și 10^9).\nAfișează valoarea minimă și valoarea maximă din vector, separate printr-un spațiu.",
                                        'difficulty' => 'easy',
                                        'tags' => ['vectori', 'initializare_variabile', 'conditii_limita'],
                                        'tests' => [
                                            ["5\n4 -2 9 0 3", '-2 9', false, 25],
                                            ["3\n-10 -5 -20", '-20 -5', false, 25],
                                            ["1\n42", '42 42', true, 25],
                                            ["4\n1000000000 -1000000000 0 5", '-1000000000 1000000000', true, 25],
                                        ],
                                    ],
                                    [
                                        'name' => 'Elemente strict mai mari decât media',
                                        'description' => "Se citesc `N` (1 ≤ N ≤ 1000) și `N` numere întregi.\nSă se afișeze câte elemente din șir sunt **strict mai mari** decât media aritmetică a tuturor elementelor.",
                                        'difficulty' => 'easy',
                                        'tags' => ['vectori', 'logica_algoritmica'],
                                        'tests' => [
                                            ["5\n1 2 3 4 5", '2', false, 25],
                                            ["4\n10 10 10 10", '0', false, 25],
                                            ["3\n-3 0 6", '1', true, 25],
                                            ["2\n1 2", '1', true, 25],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                    ],
                ],
                [
                    'slug' => 'clasa-10',
                    'title' => 'Clasa a X-a',
                    'order' => 2,
                    'chapters' => [
                        [
                            'slug' => 'siruri-de-caractere',
                            'title' => 'Șiruri de caractere',
                            'description' => 'Prelucrarea textelor, vocale/consoane, frecvențe de litere și anagrame.',
                            'order' => 1,
                            'lesson' => [
                                'slug' => 'operatii-cu-siruri-de-caractere',
                                'title' => 'Operații esențiale cu `std::string` / `str`',
                                'tags' => ['siruri_caractere', 'logica_algoritmica'],
                                'markdown' => <<<'MD'
# Șiruri de caractere

În C++ modern recomandăm `std::string` (din `<string>`), iar în Python tipul nativ `str`.

## Tehnici frecvente
- Parcurgerea caracter cu caracter: `for (char c : s)`
- Vector de frecvență pentru litere mici `'a'..'z'`: `int freq[26] = {}; freq[c - 'a']++;`
- Două cuvinte sunt **anagrame** dacă au exact același vector de frecvență pentru literele lor.
MD,
                                'problems' => [
                                    [
                                        'name' => 'Numărul de vocale dintr-un cuvânt',
                                        'description' => "Se citește un cuvânt format doar din litere mici ale alfabetului englez (lungime ≤ 1000).\nSă se afișeze numărul de vocale (`a, e, i, o, u`) din cuvânt.",
                                        'difficulty' => 'easy',
                                        'tags' => ['siruri_caractere', 'citire_afisare'],
                                        'tests' => [
                                            ['informatica', '5', false, 25],
                                            ['ritm', '1', false, 25],
                                            ['aeiou', '5', true, 25],
                                            ['xyz', '0', true, 25],
                                        ],
                                    ],
                                    [
                                        'name' => 'Verificare anagrame',
                                        'description' => "Se citesc două cuvinte formate din litere mici ale alfabetului englez (lungime ≤ 1000).\nAfișează `DA` dacă sunt anagrame (conțin exact aceleași litere cu aceleași frecvențe), altfel `NU`.",
                                        'difficulty' => 'medium',
                                        'tags' => ['siruri_caractere', 'structuri_date'],
                                        'tests' => [
                                            ["listen\nsilent", 'DA', false, 25],
                                            ["abc\nabd", 'NU', false, 25],
                                            ["aabb\nabab", 'DA', true, 25],
                                            ["aa\naaa", 'NU', true, 25],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                        [
                            'slug' => 'recursivitate-si-divide',
                            'title' => 'Recursivitate și Divide et Impera',
                            'description' => 'Funcții recursive, condiții de oprire, CMMDC și exponențiere rapidă.',
                            'order' => 2,
                            'lesson' => [
                                'slug' => 'recursivitate-si-exponentiere-rapida',
                                'title' => 'Recursivitate, Euclid și exponențiere rapidă',
                                'tags' => ['recursivitate', 'complexitate_timp', 'conditii_limita'],
                                'markdown' => <<<'MD'
# Recursivitate și Divide et Impera

Orice funcție recursivă are nevoie de:
1. **Caz de bază (condiție de oprire)** — previne recursivitatea infinită (`Runtime Error` / stack overflow).
2. **Pas recursiv** — reduce dimensiunea problemei către cazul de bază.

## Algoritmul lui Euclid (CMMDC)
`cmmdc(a, b) = b == 0 ? a : cmmdc(b, a % b)` — complexitate O(log(min(a, b))).

## Exponențiere rapidă O(log n)
Pentru a calcula `a^n mod M`:
- Dacă `n == 0`, rezultatul este `1`.
- Dacă `n` este par, `a^n = (a^(n/2))^2`.
- Dacă `n` este impar, `a^n = a * a^(n-1)`.
MD,
                                'problems' => [
                                    [
                                        'name' => 'Cel mai mare divizor comun (Euclid)',
                                        'description' => "Se citesc două numere naturale `a` și `b` (1 ≤ a, b ≤ 10^18).\nSă se afișeze cel mai mare divizor comun al lor.",
                                        'difficulty' => 'easy',
                                        'tags' => ['recursivitate', 'divizibilitate', 'tipuri_date_overflow'],
                                        'tests' => [
                                            ['24 36', '12', false, 25],
                                            ['17 13', '1', false, 25],
                                            ['100 100', '100', true, 25],
                                            ['1000000000000 500000000000', '500000000000', true, 25],
                                        ],
                                    ],
                                    [
                                        'name' => 'Exponențiere rapidă modulo 10^9+7',
                                        'description' => "Se citesc două numere naturale `a` și `n` (0 ≤ a, n ≤ 10^9, nu ambele 0).\nAfișează `(a^n) mod 1000000007` în complexitate O(log n).",
                                        'difficulty' => 'medium',
                                        'tags' => ['recursivitate', 'complexitate_timp', 'tipuri_date_overflow'],
                                        'tests' => [
                                            ['2 10', '1024', false, 25],
                                            ['3 0', '1', false, 25],
                                            ['2 30', '73741817', true, 25],
                                            ['123456 789012', '838735455', true, 25],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                        [
                            'slug' => 'structuri-date-liniare',
                            'title' => 'Stivă, Coadă și Probleme de Logică',
                            'description' => 'Parantezări corecte cu stiva și prelucrări eficiente în O(n).',
                            'order' => 3,
                            'lesson' => [
                                'slug' => 'stiva-si-parantezari-corecte',
                                'title' => 'Stiva (LIFO) și verificarea parantezărilor',
                                'tags' => ['structuri_date', 'logica_algoritmica', 'conditii_limita'],
                                'markdown' => <<<'MD'
# Stiva (LIFO — Last In, First Out)

O **stivă** permite inserarea (`push`) și extragerea (`pop`) doar la un singur capăt (`top`).

## Exemplu clasic: parantezare corectă
Parcurgem șirul de paranteze:
- La o paranteză deschisă `(`, `[`, `{` → o punem pe stivă.
- La o paranteză închisă `)`, `]`, `}` → verificăm dacă stiva **nu este goală** și vârful stivei este perechea corespunzătoare, apoi facem `pop`.
- La final, parantezarea este corectă doar dacă **stiva este goală**.
MD,
                                'problems' => [
                                    [
                                        'name' => 'Verificare parantezare corectă',
                                        'description' => "Se dă un șir format din caracterele `(`, `)`, `[`, `]`, `{`, `}` (lungime ≤ 100.000).\nAfișează `DA` dacă șirul este parantezat corect, respectiv `NU` altfel.",
                                        'difficulty' => 'medium',
                                        'tags' => ['structuri_date', 'conditii_limita', 'logica_algoritmica'],
                                        'tests' => [
                                            ['({[]})', 'DA', false, 25],
                                            ['([)]', 'NU', false, 25],
                                            ['(((', 'NU', true, 25],
                                            ['()[]{}', 'DA', true, 25],
                                        ],
                                    ],
                                    [
                                        'name' => 'Sume parțiale pe intervale',
                                        'description' => "Se dă un șir de `N` numere întregi (1 ≤ N ≤ 100.000) și `Q` interogări (1 ≤ Q ≤ 100.000) de forma `l r` (1 ≤ l ≤ r ≤ N).\nPentru fiecare interogare, afișează pe o linie separată suma elementelor de la poziția `l` la `r` (inclusiv).\nFolosește sume parțiale în O(N + Q).",
                                        'difficulty' => 'hard',
                                        'tags' => ['vectori', 'complexitate_timp', 'tipuri_date_overflow'],
                                        'tests' => [
                                            ["5 2\n1 2 3 4 5\n1 3\n2 5", "6\n14", false, 25],
                                            ["3 2\n-5 10 -3\n1 2\n2 3", "5\n7", false, 25],
                                            ["1 1\n1000000000\n1 1", '1000000000', true, 25],
                                            ["4 2\n1000000000 1000000000 1000000000 1000000000\n1 4\n2 3", "4000000000\n2000000000", true, 25],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                    ],
                ],
            ];

            foreach ($catalog as $gradeData) {
                /** @var CurriculumGrade $grade */
                $grade = CurriculumGrade::query()->create([
                    'slug' => $gradeData['slug'],
                    'title' => $gradeData['title'],
                    'order_index' => $gradeData['order'],
                ]);

                foreach ($gradeData['chapters'] as $chData) {
                    /** @var CurriculumChapter $chapter */
                    $chapter = CurriculumChapter::query()->create([
                        'grade_id' => $grade->id,
                        'slug' => $chData['slug'],
                        'title' => $chData['title'],
                        'description' => $chData['description'],
                        'order_index' => $chData['order'],
                    ]);

                    $lessonData = $chData['lesson'];
                    /** @var CurriculumLesson $lesson */
                    $lesson = CurriculumLesson::query()->create([
                        'chapter_id' => $chapter->id,
                        'slug' => $lessonData['slug'],
                        'title' => $lessonData['title'],
                        'content_markdown' => $lessonData['markdown'],
                        'concept_tags' => $lessonData['tags'],
                        'order_index' => 1,
                    ]);

                    foreach ($lessonData['problems'] as $pData) {
                        /** @var Problem $problem */
                        $problem = Problem::query()->create([
                            'classroom_id' => null,
                            'lesson_id' => $lesson->id,
                            'is_public' => true,
                            'name' => $pData['name'],
                            'description' => $pData['description'],
                            'difficulty' => $pData['difficulty'],
                            'time_limit_ms' => 1000,
                            'memory_limit_mb' => 64,
                            'concept_tags' => $pData['tags'],
                        ]);

                        foreach ($pData['tests'] as $tc) {
                            $problem->testCases()->create([
                                'input_data' => $tc[0],
                                'expected_output' => $tc[1],
                                'is_hidden' => $tc[2],
                                'points_weight' => $tc[3],
                            ]);
                        }
                    }
                }
            }

            $this->command?->info('CurriculumSeeder: catalogul public (2 clase, 6 capitole, 6 lecții, 13 probleme) a fost populat.');
        });
    }
}
