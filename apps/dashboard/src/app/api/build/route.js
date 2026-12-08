// POST /api/build — menjalankan orchestrator build-warung.mjs (lokal saja).
// Di Vercel (process.env.VERCEL) build ditolak dengan pesan jelas: dashboard
// Vercel adalah etalase + pembaca keputusan; build jalan di mesin lokal.
// GET /api/build?slug=x — status build: baca log + decision terbaru.
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

function repoRoot() {
  return path.resolve(process.cwd(), "..", "..");
}
function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

export async function POST(req) {
  if (process.env.VERCEL) {
    return Response.json({ error: "Build hanya bisa jalan lokal (dashboard Vercel = etalase + pembaca keputusan). Jalankan: node orchestrator/build-warung.mjs --prompt \"...\" --slug <slug> --mode dry-run" }, { status: 503 });
  }
  let body;
  try { body = await req.json(); } catch { return Response.json({ error: "Body harus JSON." }, { status: 400 }); }
  const prompt = String(body.prompt || "").trim();
  const slug = slugify(body.slug || "");
  const mode = ["dry-run", "auto", "live"].includes(body.mode) ? body.mode : "dry-run";
  if (!prompt || !slug) return Response.json({ error: "prompt dan slug wajib diisi." }, { status: 400 });

  const script = path.join(repoRoot(), "orchestrator/build-warung.mjs");
  const child = spawn(process.execPath, [script, "--prompt", prompt, "--slug", slug, "--mode", mode], {
    cwd: repoRoot(), detached: true, stdio: "ignore",
  });
  child.unref();
  return Response.json({
    started: true, slug, mode,
    message: `Build ${slug} dimulai (mode ${mode}). ${mode === "dry-run" ? "Selesai dalam beberapa detik." : "Mode live/auto butuh beberapa menit — cek panel Log Cline."}`,
  });
}

export async function GET(req) {
  const slug = slugify(new URL(req.url).searchParams.get("slug") || "");
  if (!slug) return Response.json({ error: "slug wajib diisi." }, { status: 400 });
  const repo = repoRoot();
  let logTail = [];
  try {
    const raw = await fs.readFile(path.join(repo, "logs/cline", `${slug}.jsonl`), "utf-8");
    logTail = raw.trim().split("\n").filter(Boolean).slice(-20).map((l) => { try { return JSON.parse(l); } catch { return { event: "raw", message: l.slice(0, 200) }; } });
  } catch {}
  let decision = null;
  try {
    const dir = path.join(repo, "data/decisions");
    const files = (await fs.readdir(dir)).filter((f) => f.startsWith(slug + "-")).sort().reverse();
    if (files.length) decision = JSON.parse(await fs.readFile(path.join(dir, files[0]), "utf-8"));
  } catch {}
  const done = logTail.some((l) => l.event === "done");
  return Response.json({ slug, status: done ? "done" : "running", decision, logTail });
}
