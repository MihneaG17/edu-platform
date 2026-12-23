<?php

namespace App\Support;

use Illuminate\Support\Str;

class WeaknessTaxonomy
{
    /**
     * Human-readable Romanian labels for the controlled weakness taxonomy
     * (from SessionAnalysisService::STANDARD_WEAKNESS_TAGS) and common curriculum concepts.
     *
     * @var array<string, string>
     */
    public const LABELS = [
        // Standard AI Session Analysis weakness tags
        'sintaxa_cpp' => 'Sintaxă C++',
        'conditii_limita' => 'Condiții limită (edge cases)',
        'bucle_infinite' => 'Bucle și condiții de oprire',
        'gestionare_memorie' => 'Gestionare memorie și indici',
        'citire_afisare' => 'Citire și afișare (I/O)',
        'logica_algoritmica' => 'Logică algoritmică',
        'complexitate_timp' => 'Complexitate de timp',
        'structuri_date' => 'Structuri de date',
        'tipuri_date_overflow' => 'Tipuri de date și overflow',
        'recursivitate' => 'Recursivitate',
        'initializare_variabile' => 'Inițializare variabile',
        'cazuri_particulare' => 'Cazuri particulare',

        // Common curriculum & problem concept tags
        'bucle' => 'Structuri repetitive (bucle)',
        'structuri_decizionale' => 'Structuri decizionale',
        'algoritmi_elementari' => 'Algoritmi elementari',
        'divizibilitate' => 'Divizibilitate și numere prime',
        'numere_prime' => 'Numere prime',
        'cifrele_numarului' => 'Prelucrarea cifrelor unui număr',
        'tablouri' => 'Tablouri unidimensionale',
        'vectori' => 'Vectori și parcurgeri',
        'matrice' => 'Tablouri bidimensionale (matrice)',
        'siruri_caractere' => 'Șiruri de caractere',
        'sortare' => 'Algoritmi de sortare',
        'cautare_binara' => 'Căutare binară',
        'functii' => 'Subprograme și funcții',
        'pointeri' => 'Pointeri și referințe',
        'grafuri' => 'Grafuri',
        'programare_dinamica' => 'Programare dinamică',
    ];

    /**
     * Default fundamental concepts used for brand-new students (cold-start fallback).
     *
     * @var array<int, string>
     */
    public const DEFAULT_FALLBACK_CONCEPTS = [
        'conditii_limita',
        'initializare_variabile',
        'logica_algoritmica',
    ];

    public static function normalize(string $tag): string
    {
        $ascii = Str::ascii(mb_strtolower(trim($tag)));
        $snake = preg_replace('/[^a-z0-9]+/', '_', $ascii) ?? '';

        return trim($snake, '_');
    }

    public static function label(string $tag): string
    {
        $normalized = self::normalize($tag);
        if ($normalized === '') {
            return 'Algoritmică';
        }

        if (isset(self::LABELS[$normalized])) {
            return self::LABELS[$normalized];
        }

        $spaced = str_replace('_', ' ', $normalized);

        return mb_strtoupper(mb_substr($spaced, 0, 1)) . mb_substr($spaced, 1);
    }

    /**
     * Format a list of raw tags into structured `{ tag, label }` objects for API responses.
     *
     * @param  array<int, string>  $tags
     * @return array<int, array{tag: string, label: string}>
     */
    public static function formatList(array $tags): array
    {
        $result = [];
        $seen = [];

        foreach ($tags as $rawTag) {
            $normalized = self::normalize((string) $rawTag);
            if ($normalized === '' || isset($seen[$normalized])) {
                continue;
            }
            $seen[$normalized] = true;
            $result[] = [
                'tag' => $normalized,
                'label' => self::label($normalized),
            ];
        }

        return $result;
    }
}
