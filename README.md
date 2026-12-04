# roister — Lead List Qualification

Production-grade lead qualification and data cleaning pipeline built with TypeScript, Next.js (App Router), Node.js, Drizzle ORM, and PostgreSQL (Neon).

## Architecture Overview

- **Frontend (`src/app/`, `src/components/`)**: Next.js App Router with Server Components for initial page data (`Campaigns`, `Campaign Detail / Results`, `Prompts`, `Settings`) and lightweight Client Components for file drop zones, live progress monitoring, prompt editing, lead search/filtering, and settings updates. Uses an editorial three-color system (`#ffffff`, `#000000`, `#6a0f1f`).
- **API Route Handlers (`src/app/api/`)**:
  - `POST /api/campaigns` — Streams uploaded CSV rows and extracts ICP PDF text (`unpdf`), storing batch checkpoints in PostgreSQL.
  - `POST /api/campaigns/[id]/step` — Advances one batch checkpoint per call with lease-based locking for serverless-safe execution.
  - `GET /api/campaigns/[id]/progress` — Returns live persisted progress counts, stage state, and interruption/resume status.
  - `POST /api/campaigns/[id]/stop` & `POST /api/campaigns/[id]/resume` — Stops a running job cleanly and resumes from `last_completed_batch`.
  - `PATCH` / `POST /api/campaigns/[id]/prompts` — Edits or regenerates company-fit and title-fit prompts.
  - `GET /api/campaigns/[id]/leads` — Server-side paginated lead search and `qualified` / `dropped` / `all` filtering.
  - `GET /api/campaigns/[id]/export` — Streams qualified leads directly from PostgreSQL as a CSV response.
  - `GET` / `PUT /api/settings` — Reads and updates model, batch size, and personal email domains.
- **Job Runner (`src/server/pipeline.ts`)**: Executes the five pipeline stages in order (`import` → `clean` → `company_fit` → `title_fit` → `finalise`), committing `last_completed_batch` and recalculating database counts after every batch so interrupted or stopped jobs resume cleanly.
- **Database (`src/db/`, `drizzle/`)**: PostgreSQL accessed via Drizzle ORM (`pg`), with `campaigns`, `jobs`, `leads`, `company_fit_cache`, `title_fit_cache`, and `settings` tables. Indexed on `campaign_id`, `email`, `(campaign_id, normalized_email)`, `(campaign_id, batch_number)`, and `(campaign_id, final_status)`.
- **LLM Layer (`src/lib/llm/client.ts`)**: Uses the Google Gemini API (`generateContent` with JSON mode) by default—and also supports OpenAI-compatible or Anthropic endpoints—to generate ICP prompts and classify unique companies and job titles in compact batches with strict Zod schema validation (`{"id": ..., "result": "fit" | "no_fit"}`) and targeted retries on malformed JSON responses.

## Handling Large Datasets

1. **Streaming CSV Import**: Uses `csv-parse` directly over the uploaded file `Readable` stream (`src/lib/csv-stream.ts`), buffering only `batchSize` rows (default `500`) at a time and recording unparseable row errors without loading the entire CSV into memory.
2. **Bulk Inserts & Bulk Updates**: Inserts batches of 500 leads per statement and applies post-fit cleaning/checks in a single SQL `VALUES` update per batch.
3. **Domain & Title Caching**: Deduplicates unique company domains (`company_fit_cache`) and job titles (`title_fit_cache`) per campaign and prompt hash so repeated companies or titles are never re-scored by the LLM.
4. **Resumable Checkpoints**: Persists `status`, `current_stage`, `last_completed_batch`, and an atomic `locked_at` lease in `jobs` so large uploads process across short serverless requests without timing out and recover cleanly after interruption.
5. **Indexed Queries & Streamed Export**: Uses B-tree indexes on `campaign_id` and `email` for fast filtering and exports qualified rows via keyset pagination (`row_index > lastRowIndex`) straight into a Web `ReadableStream`.

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Fill in `DATABASE_URL` (Neon PostgreSQL connection string), `GEMINI_API_KEY`, and `LLM_MODEL` (defaults to `gemini-3.1-flash-lite`).

3. **Run database migrations**:
   ```bash
   npm run db:migrate
   ```

4. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
