# Rephta (रेफ़्ता)

A Rekhta-inspired Single Page Poetry Archive with dual-script reading (**English / Romanized** by default + **Devanagari Hindi** toggle), author playlists, and a native **Poet Studio** for authenticated authors to publish, edit, and delete works.

## Features
- **Poetry Feed (`#/`)**: Featured couplet banner (*Sher-e-Khas*), live search, form filters (`Nazm` / `Sher`), and sorting.
- **Poets Directory & Playlists (`#/poets`, `#/poet/:id`)**: Browse each author’s works in a dedicated playlist with in-playlist navigation.
- **Dual-Script Reader (`#/poem/:id`)**: Defaults to Romanized English with instant `English | हिन्दी` toggle, copy text, and shareable links.
- **Poet Studio (`#/studio`)**: Native author login (salted `scrypt` + signed HMAC tokens) and poem editor with strict author ownership checks.

## Tech Stack
- **Frontend**: Zero-dependency vanilla HTML, CSS, and ES Modules (`index.html`, `styles.css`, `app.js`)
- **Backend**: Vercel Serverless Functions (`api/auth.js`, `api/poems.js`)
- **Database**: Supabase Postgres with Row Level Security (`supabase/migrations/001_rephta_schema.sql`)

## Setup
1. Run `supabase/migrations/001_rephta_schema.sql` in your Supabase project.
2. Seed authors/poems from a local (gitignored) JSON file:
   ```bash
   SUPABASE_URL="https://<ref>.supabase.co" \
   SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
   node scripts/seed-supabase.mjs ./seed.local.json
   ```
3. Configure environment variables in Vercel:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `AUTH_SECRET`
4. Deploy with `vercel --prod`.
