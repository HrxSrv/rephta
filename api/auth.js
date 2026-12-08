import { getAuthFromRequest, signToken, verifyPassword } from "./_lib/auth.js";
import { isSupabaseConfigured, mapAuthorRow, sbRequest } from "./_lib/supabase.js";

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  return {};
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (!isSupabaseConfigured()) {
    return res.status(503).json({
      error: "Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.",
    });
  }

  try {
    if (req.method === "GET") {
      const session = getAuthFromRequest(req);
      if (!session) {
        return res.status(401).json({ error: "Not authenticated" });
      }
      const rows = await sbRequest(
        `authors?id=eq.${encodeURIComponent(session.authorId)}&select=*`
      );
      if (!rows || rows.length === 0) {
        return res.status(401).json({ error: "Author not found" });
      }
      return res.status(200).json({ author: mapAuthorRow(rows[0]) });
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const username = String(body.username || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!username || !password) {
        return res.status(400).json({ error: "Username and password are required." });
      }

      const credRows = await sbRequest(
        `author_credentials?username=eq.${encodeURIComponent(username)}&select=author_id,username,password_hash`
      );
      if (!credRows || credRows.length === 0) {
        return res.status(401).json({ error: "Invalid username or password." });
      }

      const cred = credRows[0];
      if (!verifyPassword(password, cred.password_hash)) {
        return res.status(401).json({ error: "Invalid username or password." });
      }

      const authorRows = await sbRequest(
        `authors?id=eq.${encodeURIComponent(cred.author_id)}&select=*`
      );
      if (!authorRows || authorRows.length === 0) {
        return res.status(500).json({ error: "Author profile missing." });
      }

      const author = mapAuthorRow(authorRows[0]);
      const token = signToken({
        authorId: author.id,
        username: author.username,
        name: author.name,
      });

      return res.status(200).json({ token, author });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("/api/auth error:", err);
    return res.status(err.status || 500).json({ error: err.message || "Authentication error" });
  }
}
