import type { QuizQuestionType, QuizSourceType } from '@/lib/types';

const CONCEPT_LABELS: Record<string, string> = {
  sintaxa_cpp: 'Sintaxă C++',
  conditii_limita: 'Condiții limită (edge cases)',
  bucle_infinite: 'Bucle și condiții de oprire',
  gestionare_memorie: 'Gestionare memorie și indici',
  citire_afisare: 'Citire și afișare (I/O)',
  logica_algoritmica: 'Logică algoritmică',
  complexitate_timp: 'Complexitate de timp',
  structuri_date: 'Structuri de date',
  tipuri_date_overflow: 'Tipuri de date și overflow',
  recursivitate: 'Recursivitate',
  initializare_variabile: 'Inițializare variabile',
  cazuri_particulare: 'Cazuri particulare',
  bucle: 'Structuri repetitive (bucle)',
  structuri_decizionale: 'Structuri decizionale',
  algoritmi_elementari: 'Algoritmi elementari',
  divizibilitate: 'Divizibilitate și numere prime',
  numere_prime: 'Numere prime',
  cifrele_numarului: 'Prelucrarea cifrelor',
  tablouri: 'Tablouri unidimensionale',
  vectori: 'Vectori și parcurgeri',
  matrice: 'Matrice',
  siruri_caractere: 'Șiruri de caractere',
  sortare: 'Algoritmi de sortare',
  cautare_binara: 'Căutare binară',
  functii: 'Subprograme și funcții',
  pointeri: 'Pointeri și referințe',
  grafuri: 'Grafuri',
  programare_dinamica: 'Programare dinamică',
};

const MONTHS_RO = [
  'ian.',
  'feb.',
  'mar.',
  'apr.',
  'mai',
  'iun.',
  'iul.',
  'aug.',
  'sep.',
  'oct.',
  'nov.',
  'dec.',
];

// JS Date.getDay(): 0 = Sunday .. 6 = Saturday
const WEEKDAY_INITIALS_RO = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

export function formatConceptLabel(tag: string): string {
  const key = tag.trim().toLowerCase();
  if (CONCEPT_LABELS[key]) {
    return CONCEPT_LABELS[key];
  }
  const spaced = key.replace(/_/g, ' ');
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : 'Algoritmică';
}

export function formatQuestionTypeLabel(type: QuizQuestionType): string {
  switch (type) {
    case 'code_trace':
      return 'Urmărește codul';
    case 'find_bug':
      return 'Găsește bug-ul';
    case 'multiple_choice':
      return 'Concept teoretic';
  }
}

export function formatQuizSourceLabel(source: QuizSourceType): string {
  switch (source) {
    case 'ai_weaknesses':
      return 'Personalizat din activitatea ta web';
    case 'classroom_concepts':
      return 'Bazat pe conceptele clasei tale';
    case 'catalog_fallback':
      return 'Mod explorare — concepte de bază';
  }
}

export function parseIsoDateLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function formatShortDateRo(dateStr: string): string {
  const date = parseIsoDateLocal(dateStr);
  return `${date.getDate()} ${MONTHS_RO[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatDueDateRo(isoStr: string | null): string | null {
  if (!isoStr) return null;
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return null;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} ${MONTHS_RO[date.getMonth()]}, ${hh}:${mm}`;
}

export function getWeekdayInitialRo(dateStr: string): string {
  const date = parseIsoDateLocal(dateStr);
  return WEEKDAY_INITIALS_RO[date.getDay()] ?? 'L';
}

export function getDayOfMonth(dateStr: string): number {
  return parseIsoDateLocal(dateStr).getDate();
}

export function getInitials(
  firstName?: string | null,
  lastName?: string | null,
  email?: string | null
): string {
  const parts = [firstName, lastName]
    .map((p) => p?.trim() ?? '')
    .filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (email ?? 'E').slice(0, 2).toUpperCase();
}
