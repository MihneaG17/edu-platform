# Edu Platform — Platformă Educațională cu Evaluator Automat și Agenți AI

Platformă web pentru învățarea programării (C++ & Python) cu evaluator automat izolat în containere Docker, Tutor AI Socratic în timp real (cu RAG pe materiale de curs via `pgvector`), Agent AI asincron de analiză a telemetriei sesiunii și Dashboard analitic pentru profesori.

## Stack Tehnologic

- **Monorepo:** Turborepo + `pnpm`
- **Frontend (`apps/web`):** Next.js 16 (App Router) • React 19 • Tailwind CSS v4 • Monaco Editor • Recharts
- **Backend (`apps/api`):** Laravel 13 • PHP 8.3+ • `firebase/php-jwt` (JWKS ES256 / HS256) • `smalot/pdfparser`
- **Bază de date & Auth (`supabase/`):** Supabase PostgreSQL + `pgvector` (HNSW) + Supabase Auth
- **Evaluator Sandbox:** Docker izolat (`gcc:14` pentru C++17, `python:3.12-slim` pentru Python 3.12)
- **AI (Tutor + Embeddings + Analiză sesiune):** Google Gemini API sau OpenAI API

## Funcționalități Principale

- **Catalog Public de Lecții & Probleme (`/catalog`):** structurat pe clase, capitole și lecții Markdown, cu bară de căutare și filtrare (clasă, capitol, dificultate, concept, status rezolvare).
- **Clase, Teme & Materiale RAG (`/dashboard/classrooms/[id]`):**
  - Gestiune clase cu cod de invitație;
  - Teme (*Assignments*) cu termen limită, combinând probleme din catalogul public și probleme custom, cu asignare către toată clasa sau către elevi selectați + notificări pentru elevi;
  - CRUD complet pentru probleme custom (1–20 cazuri de test publice/ascunse cu ponderi de punctaj);
  - Upload materiale de studiu (Text/Markdown, `.txt`, `.md`, `.pdf`) cu împărțire în fragmente și indexare vectorială `pgvector` (sincronă pentru texte scurte, asincronă în coadă pentru PDF-uri/texte lungi).
- **Workspace de Rezolvare (`/dashboard/problems/[id]`):**
  - Editor Monaco (C++17 & Python 3.12), buton rapid **Rulează** (teste publice sau input custom) și **Evaluează soluția (Submit)**;
  - Istoric submisii cu încărcare în editor + gamificare (XP și streak zilnic);
  - **Tutor AI Socratic** cu 3 niveluri progresive de indicii, protecție anti-spoiling, context RAG din lecție/materiale și feedback 👍/👎.
- **Telemetrie & Agent Asincron:** colectare pauze, paste-uri mari, erori și interacțiuni tutor → `AnalyzeSubmissionSessionJob` salvează rezumatul pedagogic și tag-urile de lacune (`weaknesses`) în `ai_session_analyses`.
- **Dashboard Analitic Profesor (`/dashboard/classrooms/[id]/analytics`):** KPIs de clasă, grafice `Recharts` (Top Puncte Vulnerabile via `UNNEST`, Distribuție Erori), panou *„Unde să insiști la următoarea oră”*, Matrice Elevi × Probleme cu drawere de detalii, Export CSV și Print.

---

## Cerințe Preliminare

- **Node.js** 20+ și **`pnpm`** 9+
- **PHP** 8.3+ și **Composer**
- **Docker Desktop** pornit (pentru evaluarea izolată a codului C++ / Python)
- Cont / proiect **Supabase** (sau Supabase CLI local)
- Cheie API **Gemini** (`GEMINI_API_KEY`) sau **OpenAI** (`OPENAI_API_KEY`)

---

## Ghid de Instalare și Pornire Locală

### 1. Instalare dependențe

```bash
# Din rădăcina edu-platform/
pnpm install

# Dependențe backend Laravel
cd apps/api
composer install
```

### 2. Imagini Docker pentru Evaluatorul Sandbox

Descarcă imaginile folosite de `CodeRunnerService`:

```bash
docker pull gcc:14
docker pull python:3.12-slim
```

### 3. Configurare variabile de mediu (`.env`)

#### Backend (`apps/api/.env`)
Copiază `apps/api/.env.example` în `apps/api/.env`, generează cheia aplicației (`php artisan key:generate`) și completează:

```env
APP_URL=http://127.0.0.1:8000

# Baza de date Supabase PostgreSQL
DB_CONNECTION=pgsql
DB_HOST=db.<project-ref>.supabase.co
DB_PORT=5432
DB_DATABASE=postgres
DB_USERNAME=postgres
DB_PASSWORD=<parola-ta>
DB_SSLMODE=require

# Coadă asincronă (folosește tabela `jobs` din PostgreSQL)
QUEUE_CONNECTION=database

# Verificare JWT Supabase Auth
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_JWT_SECRET=<jwt-secret-supabase>

# Provider AI (gemini sau openai)
AI_PROVIDER=gemini
GEMINI_API_KEY=<cheia-ta-gemini>
GEMINI_TUTOR_MODEL=gemini-3.5-flash-lite
```

#### Frontend (`apps/web/.env.local`)

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key-supabase>
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

### 4. Aplicare migrații Supabase & Populare date (Seed)

Aplică toate migrațiile SQL din `supabase/migrations/` pe baza de date Supabase (via Supabase CLI `supabase db push` sau SQL Editor), apoi rulează seeder-ele:

```bash
cd apps/api

# Populează atât Catalogul Public (CurriculumSeeder), cât și clasa demo (DemoClassroomSeeder)
php artisan db:seed

# Sau individual:
php artisan db:seed --class=CurriculumSeeder
php artisan db:seed --class=DemoClassroomSeeder
```

### 5. Pornirea aplicației în modul de dezvoltare

Deschide **3 terminale** separate:

```bash
# Terminal 1 — Backend Laravel API (port 8000)
cd apps/api
php artisan serve

# Terminal 2 — Worker de cozi (pentru Analiza AI asincronă și indexarea PDF-urilor RAG)
cd apps/api
php artisan queue:work --tries=3

# Terminal 3 — Frontend Next.js (port 3000)
pnpm --filter web dev
```

Aplicația web va fi disponibilă la `http://localhost:3000`, iar API-ul Laravel la `http://127.0.0.1:8000/api/health`.

### 6. Pornire unificată cu Docker Compose (Demo Reproductibil)

Pentru demo complet (`web`, `api`, `queue-worker`, `redis`), după configurarea `apps/api/.env` și `apps/web/.env.local`:

```bash
# Din rădăcina edu-platform/
docker compose up --build
```

---

## Teste și Verificări

```bash
# Teste automate backend (PHPUnit)
cd apps/api
php artisan test

# Benchmark & teste de securitate Sandbox Docker (TLE, OOM, fork bomb, rețea, FS read-only)
php artisan sandbox:benchmark

# Export JSON al benchmark-ului pentru tabelele din lucrarea de licență
php artisan sandbox:benchmark --json

# Type-check & lint frontend
pnpm --filter web check-types
pnpm --filter web lint
```

---

## Structura Repository-ului

```text
edu-platform/
├── apps/
│   ├── api/                 # Laravel 13 REST API, Sandbox Docker, Servicii AI, Cozi & Teste
│   └── web/                 # Next.js 16 App Router (Dashboard, Catalog, Monaco, Tutor, Analytics)
├── supabase/
│   └── migrations/          # Migrații PostgreSQL + pgvector + triggeri Auth
├── package.json
└── turbo.json
```
