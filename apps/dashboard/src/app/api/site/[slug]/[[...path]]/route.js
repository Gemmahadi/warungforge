// GET /api/site/<slug>/[...path] — menyajikan file statis sites/<slug>/ untuk preview.
// Lokal: baca dari repo. Vercel: file tidak ikut ter-deploy → halaman penjelasan.
import { promises as fs } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function repoRoot() {
  return path.resolve(process.cwd(), "..", "..");
}

export async function GET(_req, { params }) {
  const slug = String(params.slug || "").replace(/[^a-z0-9-]/g, "");
  const sub = (params.path || []).join("/");
  const rel = sub === "" ? "index.html" : sub;
  if (rel.includes("..") || slug === "_template" || !slug) {
    return new Response("Tidak ditemukan.", { status: 404 });
  }
  const file = path.join(repoRoot(), "sites", slug, rel);
  try {
    const buf = await fs.readFile(file);
    const ext = path.extname(rel).toLowerCase();
    return new Response(buf, { headers: { "Content-Type": MIME[ext] || "application/octet-stream" } });
  } catch {
    return new Response(
      `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Preview tidak tersedia</title></head><body style="font-family:sans-serif;max-width:640px;margin:60px auto;padding:0 20px"><h1>Preview situs “${slug}” tidak tersedia di sini</h1><p>Deploy Vercel tidak membawa folder <code>sites/</code>. Jalankan dashboard secara lokal (<code>npm run dev</code> di <code>apps/dashboard</code>) untuk melihat preview, atau buka kodenya di <a href="https://github.com/Gemmahadi/warungforge/tree/main/sites/${slug}">GitHub</a>.</p></body></html>`,
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
}
