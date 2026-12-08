-- Rephta Kabila Museum & Time Capsule Schema
-- Tables: kabila_wrapped, kabila_quotes, kabila_chronicles, kabila_wiki, kabila_alliances

create table if not exists public.kabila_wrapped (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.kabila_quotes (
  id text primary key,
  author_id text not null references public.authors(id) on delete cascade,
  author text not null,
  quote text not null,
  context text not null default '',
  category text not null default 'Savage',
  chat_source text not null default 'Kabila',
  quoted_date date not null default current_date,
  display_date text not null,
  wah_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_kabila_quotes_date on public.kabila_quotes (quoted_date desc, created_at desc);
create index if not exists idx_kabila_quotes_author on public.kabila_quotes (author_id);

create table if not exists public.kabila_chronicles (
  id text primary key,
  era_order integer not null,
  period text not null,
  title text not null,
  subtitle text not null default '',
  summary text not null,
  highlights jsonb not null default '[]'::jsonb,
  related_poem_ids jsonb not null default '[]'::jsonb,
  chat_era text not null default 'dev'
);

create index if not exists idx_kabila_chronicles_order on public.kabila_chronicles (era_order asc);

create table if not exists public.kabila_wiki (
  id text primary key,
  term text not null,
  category text not null default 'Lore',
  short_def text not null,
  full_lore text not null,
  related_members jsonb not null default '[]'::jsonb,
  created_by text references public.authors(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_kabila_wiki_term on public.kabila_wiki (term);

create table if not exists public.kabila_alliances (
  id text primary key,
  member_a text not null references public.authors(id) on delete cascade,
  member_b text not null references public.authors(id) on delete cascade,
  mentions_ab integer not null default 0,
  mentions_ba integer not null default 0,
  label text not null,
  stance text not null default 'Rivalry',
  description text not null,
  sort_order integer not null default 0
);

-- Enable RLS on all museum tables
alter table public.kabila_wrapped enable row level security;
alter table public.kabila_quotes enable row level security;
alter table public.kabila_chronicles enable row level security;
alter table public.kabila_wiki enable row level security;
alter table public.kabila_alliances enable row level security;

-- Public read-only policies
drop policy if exists "Public can read wrapped" on public.kabila_wrapped;
create policy "Public can read wrapped" on public.kabila_wrapped for select to anon, authenticated using (true);

drop policy if exists "Public can read quotes" on public.kabila_quotes;
create policy "Public can read quotes" on public.kabila_quotes for select to anon, authenticated using (true);

drop policy if exists "Public can read chronicles" on public.kabila_chronicles;
create policy "Public can read chronicles" on public.kabila_chronicles for select to anon, authenticated using (true);

drop policy if exists "Public can read wiki" on public.kabila_wiki;
create policy "Public can read wiki" on public.kabila_wiki for select to anon, authenticated using (true);

drop policy if exists "Public can read alliances" on public.kabila_alliances;
create policy "Public can read alliances" on public.kabila_alliances for select to anon, authenticated using (true);

grant select on public.kabila_wrapped, public.kabila_quotes, public.kabila_chronicles, public.kabila_wiki, public.kabila_alliances to anon, authenticated;
