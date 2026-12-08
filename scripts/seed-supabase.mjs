import crypto from "node:crypto";
import fs from "node:fs";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SEED_FILE = process.argv[2] || process.env.SEED_FILE || "";

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
  process.exit(1);
}

if (!SEED_FILE || !fs.existsSync(SEED_FILE)) {
  console.error("Usage: node scripts/seed-supabase.mjs <path-to-seed.json>");
  console.error("Expected JSON shape: { authors: [...], credentials: [...], poems: [...] }");
  process.exit(1);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

async function upsert(table, rows, onConflict) {
  if (!rows.length) return;
  const url = `${SUPABASE_URL}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Upsert ${table} failed (${res.status}): ${text}`);
  }
}

async function main() {
  const seed = JSON.parse(fs.readFileSync(SEED_FILE, "utf8"));
  const authors = seed.authors || [];
  const credentials = seed.credentials || [];
  const poems = seed.poems || [];

  const authorRows = authors.map((a) => ({
    id: a.id,
    username: a.username,
    name: a.name,
    pen_name: a.penName,
    initials: a.initials,
    tagline: a.tagline || "",
    accent: a.accent || "#1E3A5F",
  }));

  const credRows = credentials.map((c) => ({
    author_id: c.authorId,
    username: c.username,
    password_hash: hashPassword(c.password),
  }));

  const poemRows = poems.map((p) => ({
    id: p.id,
    author_id: p.authorId,
    author: p.author,
    title_en: p.titleEn,
    title_hi: p.titleHi || p.titleEn,
    en: p.en,
    hi: p.hi || p.en,
    form: p.form === "sher" ? "sher" : "nazm",
    published_date: p.date,
    display_date: p.displayDate,
  }));

  await upsert("authors", authorRows, "id");
  await upsert("author_credentials", credRows, "author_id");
  await upsert("poems", poemRows, "id");

  console.log(`Seeded ${authorRows.length} authors, ${credRows.length} credentials, ${poemRows.length} poems.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
