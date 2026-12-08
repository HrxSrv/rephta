import crypto from "node:crypto";
import { getAuthFromRequest } from "./_lib/auth.js";
import {
  formatDisplayDate,
  isSupabaseConfigured,
  mapAuthorRow,
  mapPoemRow,
  sbRequest,
  slugify,
} from "./_lib/supabase.js";

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  return {};
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  try {
    if (req.method === "GET") {
      if (!isSupabaseConfigured()) {
        return res.status(200).json({
          source: "unconfigured",
          configured: false,
          authors: [],
          poems: [],
        });
      }

      const [authorRows, poemRows] = await Promise.all([
        sbRequest("authors?select=*&order=created_at.asc"),
        sbRequest("poems?select=*&order=published_date.desc,created_at.desc"),
      ]);

      return res.status(200).json({
        source: "supabase",
        configured: true,
        authors: (authorRows || []).map(mapAuthorRow),
        poems: (poemRows || []).map(mapPoemRow),
      });
    }

    if (!isSupabaseConfigured()) {
      return res.status(503).json({
        error: "Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.",
      });
    }

    const session = getAuthFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: "Please sign in as an author first." });
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const titleEn = String(body.titleEn || "").trim();
      const titleHi = String(body.titleHi || titleEn).trim();
      const en = String(body.en || "").trim();
      const hi = String(body.hi || en).trim();
      const form = body.form === "sher" ? "sher" : "nazm";
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ""))
        ? String(body.date)
        : new Date().toISOString().slice(0, 10);

      if (!titleEn || !en) {
        return res.status(400).json({
          error: "English title and poem text are required.",
        });
      }

      const baseSlug = slugify(titleEn);
      const uniqueSuffix = crypto.randomBytes(2).toString("hex");
      const id = `${baseSlug}-${uniqueSuffix}`;

      const inserted = await sbRequest("poems", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: {
          id,
          author_id: session.authorId,
          author: session.name,
          title_en: titleEn,
          title_hi: titleHi,
          en,
          hi,
          form,
          published_date: date,
          display_date: formatDisplayDate(date),
        },
      });

      return res.status(201).json({ poem: mapPoemRow(inserted[0]) });
    }

    if (req.method === "PUT") {
      const body = await readJsonBody(req);
      const id = String(body.id || "").trim();
      if (!id) {
        return res.status(400).json({ error: "Poem ID is required." });
      }

      const existingRows = await sbRequest(
        `poems?id=eq.${encodeURIComponent(id)}&select=id,author_id`
      );
      if (!existingRows || existingRows.length === 0) {
        return res.status(404).json({ error: "Poem not found." });
      }
      if (existingRows[0].author_id !== session.authorId) {
        return res.status(403).json({ error: "You can only edit your own poems." });
      }

      const titleEn = String(body.titleEn || "").trim();
      const titleHi = String(body.titleHi || titleEn).trim();
      const en = String(body.en || "").trim();
      const hi = String(body.hi || en).trim();
      const form = body.form === "sher" ? "sher" : "nazm";
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ""))
        ? String(body.date)
        : new Date().toISOString().slice(0, 10);

      if (!titleEn || !en) {
        return res.status(400).json({
          error: "English title and poem text are required.",
        });
      }

      const updated = await sbRequest(`poems?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: {
          title_en: titleEn,
          title_hi: titleHi,
          en,
          hi,
          form,
          published_date: date,
          display_date: formatDisplayDate(date),
        },
      });

      return res.status(200).json({ poem: mapPoemRow(updated[0]) });
    }

    if (req.method === "DELETE") {
      const id = String(req.query?.id || "").trim();
      if (!id) {
        return res.status(400).json({ error: "Poem ID is required." });
      }

      const existingRows = await sbRequest(
        `poems?id=eq.${encodeURIComponent(id)}&select=id,author_id`
      );
      if (!existingRows || existingRows.length === 0) {
        return res.status(404).json({ error: "Poem not found." });
      }
      if (existingRows[0].author_id !== session.authorId) {
        return res.status(403).json({ error: "You can only delete your own poems." });
      }

      await sbRequest(`poems?id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE",
      });

      return res.status(200).json({ deleted: id });
    }

    res.setHeader("Allow", "GET, POST, PUT, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("/api/poems error:", err);
    return res.status(err.status || 500).json({ error: err.message || "Server error" });
  }
}
