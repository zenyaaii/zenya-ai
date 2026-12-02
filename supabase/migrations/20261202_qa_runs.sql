-- «فاحص بينون» runs, shown in the admin dashboard's «الفحص» tab.
-- Written by scripts/qa/publish-run.mjs after a checker run (service role, or
-- the Supabase management API from a cloud session) and read only by
-- /api/admin/checks. RLS on with no policies: nothing here is readable with
-- the anon key.

-- One row per run: every site the checker opened, its scores and findings
-- (the CheckSite shape in components/dashboard/admin/Checks.tsx).
create table if not exists public.qa_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  at timestamptz not null,                    -- when the checker ran
  source text not null default 'manual',      -- manual | scheduled
  sites jsonb not null
);
create index if not exists qa_runs_at_idx on public.qa_runs (at desc);
alter table public.qa_runs enable row level security;

-- The first screen of each site, phone (390) and laptop (1440), as a base64
-- JPEG. Only the newest runs keep theirs: publish-run.mjs drops the rest.
create table if not exists public.qa_shots (
  run_id uuid not null references public.qa_runs (id) on delete cascade,
  site_id text not null,
  width int not null,
  jpeg text not null,
  primary key (run_id, site_id, width)
);
alter table public.qa_shots enable row level security;
