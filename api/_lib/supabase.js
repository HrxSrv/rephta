export function isSupabaseConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function sbRequest(path, { method = "GET", body, headers = {} } = {}) {
  const baseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!baseUrl || !serviceKey) {
    throw new Error("Supabase is not configured on the server.");
  }

  const res = await fetch(`${baseUrl}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const msg =
      (data && (data.message || data.error_description || data.hint)) ||
      `Supabase request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }

  return data;
}

export function mapAuthorRow(row) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    penName: row.pen_name,
    initials: row.initials,
    tagline: row.tagline,
    bio: row.bio || "",
    isRedacted: Boolean(row.is_redacted),
    accent: row.accent,
  };
}

export function mapPoemRow(row) {
  return {
    id: row.id,
    authorId: row.author_id,
    author: row.author,
    date: row.published_date,
    displayDate: row.display_date,
    form: row.form,
    titleEn: row.title_en,
    titleHi: row.title_hi,
    en: row.en,
    hi: row.hi,
  };
}

export function formatDisplayDate(isoDate) {
  const parts = String(isoDate || "").split("-");
  if (parts.length !== 3) return isoDate;
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function slugify(text) {
  return (
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "kavita"
  );
}
