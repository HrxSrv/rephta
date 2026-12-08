-- Rephta Supabase Schema
-- Run this in Supabase SQL Editor (or via `supabase db push`)

-- 1. Authors table (publicly readable)
create table if not exists public.authors (
  id text primary key,
  username text unique not null,
  name text not null,
  pen_name text not null,
  initials text not null,
  tagline text not null default '',
  accent text not null default '#1E3A5F',
  created_at timestamptz not null default now()
);

-- 2. Author credentials table (private — NEVER exposed to anon/authenticated)
create table if not exists public.author_credentials (
  author_id text primary key references public.authors(id) on delete cascade,
  username text unique not null,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

-- 3. Poems table (publicly readable; mutations only via server-side service_role API)
create table if not exists public.poems (
  id text primary key,
  author_id text not null references public.authors(id) on delete cascade,
  author text not null,
  title_en text not null,
  title_hi text not null,
  en text not null,
  hi text not null,
  form text not null check (form in ('nazm', 'sher')),
  published_date date not null default current_date,
  display_date text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for fast author playlist & chronological feed queries
create index if not exists idx_poems_author_id on public.poems (author_id);
create index if not exists idx_poems_published_date_desc on public.poems (published_date desc, created_at desc);

-- Auto-update updated_at timestamp
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_poems_updated_at on public.poems;
create trigger trg_poems_updated_at
before update on public.poems
for each row execute function public.set_updated_at();

-- Enable Row Level Security on all tables in public schema
alter table public.authors enable row level security;
alter table public.author_credentials enable row level security;
alter table public.poems enable row level security;

-- Public read-only access for authors and poems
drop policy if exists "Public can read authors" on public.authors;
create policy "Public can read authors"
  on public.authors
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Public can read poems" on public.poems;
create policy "Public can read poems"
  on public.poems
  for select
  to anon, authenticated
  using (true);

-- Explicit grants: allow anon/authenticated SELECT on authors & poems only;
-- revoke all access to author_credentials from anon/authenticated.
grant select on public.authors to anon, authenticated;
grant select on public.poems to anon, authenticated;
revoke all on public.author_credentials from anon, authenticated;
