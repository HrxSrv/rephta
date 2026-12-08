-- Add full satirical dossier (bio) and redacted-member flag to authors
alter table public.authors
  add column if not exists bio text not null default '',
  add column if not exists is_redacted boolean not null default false;
