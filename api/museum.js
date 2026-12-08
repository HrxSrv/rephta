import crypto from "node:crypto";
import { getAuthFromRequest } from "./_lib/auth.js";
import { formatDisplayDate, isSupabaseConfigured, sbRequest, slugify } from "./_lib/supabase.js";

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  return {};
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (!isSupabaseConfigured()) {
    return res.status(200).json({
      configured: false,
      wrapped: null,
      quotes: [],
      chronicles: [],
      wiki: [],
      alliances: [],
    });
  }

  try {
    if (req.method === "GET") {
      const [wrappedRows, quotes, chronicles, wiki, alliances] = await Promise.all([
        sbRequest("kabila_wrapped?id=eq.all-time&select=payload"),
        sbRequest("kabila_quotes?select=*&order=wah_count.desc,quoted_date.desc"),
        sbRequest("kabila_chronicles?select=*&order=era_order.asc"),
        sbRequest("kabila_wiki?select=*&order=term.asc"),
        sbRequest("kabila_alliances?select=*&order=sort_order.asc"),
      ]);

      return res.status(200).json({
        configured: true,
        wrapped: wrappedRows?.[0]?.payload || null,
        quotes: quotes || [],
        chronicles: chronicles || [],
        wiki: wiki || [],
        alliances: alliances || [],
      });
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const action = String(body.action || "");

      if (action === "wah") {
        const quoteId = String(body.quoteId || "").trim();
        if (!quoteId) return res.status(400).json({ error: "quoteId is required" });
        const rows = await sbRequest(
          `kabila_quotes?id=eq.${encodeURIComponent(quoteId)}&select=id,wah_count`
        );
        if (!rows || rows.length === 0) {
          return res.status(404).json({ error: "Quote not found" });
        }
        const nextCount = (rows[0].wah_count || 0) + 1;
        await sbRequest(`kabila_quotes?id=eq.${encodeURIComponent(quoteId)}`, {
          method: "PATCH",
          body: { wah_count: nextCount },
        });
        return res.status(200).json({ id: quoteId, wah_count: nextCount });
      }

      const session = getAuthFromRequest(req);
      if (!session) {
        return res.status(401).json({ error: "Sign in via Poet Studio to add entries." });
      }

      if (action === "add_quote") {
        const quote = String(body.quote || "").trim();
        const context = String(body.context || "").trim();
        const category = String(body.category || "Savage").trim();
        const authorId = String(body.authorId || session.authorId).trim();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ""))
          ? String(body.date)
          : new Date().toISOString().slice(0, 10);

        if (!quote) {
          return res.status(400).json({ error: "Quote text is required." });
        }

        const authorRows = await sbRequest(
          `authors?id=eq.${encodeURIComponent(authorId)}&select=id,name`
        );
        const authorName = authorRows?.[0]?.name || session.name;
        const id = `q-${slugify(quote.slice(0, 28))}-${crypto.randomBytes(2).toString("hex")}`;

        const inserted = await sbRequest("kabila_quotes", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: {
            id,
            author_id: authorId,
            author: authorName,
            quote,
            context,
            category,
            chat_source: "Kabila Live",
            quoted_date: date,
            display_date: formatDisplayDate(date),
            wah_count: 1,
          },
        });
        return res.status(201).json({ quote: inserted[0] });
      }

      if (action === "add_wiki") {
        const term = String(body.term || "").trim();
        const category = String(body.category || "Lore").trim();
        const shortDef = String(body.shortDef || "").trim();
        const fullLore = String(body.fullLore || shortDef).trim();

        if (!term || !shortDef) {
          return res.status(400).json({ error: "Term and short definition are required." });
        }

        const id = `wiki-${slugify(term)}-${crypto.randomBytes(2).toString("hex")}`;
        const inserted = await sbRequest("kabila_wiki", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: {
            id,
            term,
            category,
            short_def: shortDef,
            full_lore: fullLore,
            related_members: [session.authorId],
            created_by: session.authorId,
          },
        });
        return res.status(201).json({ entry: inserted[0] });
      }

      return res.status(400).json({ error: "Unknown action" });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("/api/museum error:", err);
    return res.status(err.status || 500).json({ error: err.message || "Museum API error" });
  }
}
