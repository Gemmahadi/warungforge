// Sumber data dashboard: baca langsung dari repo (lokal) atau snapshot build-time (Vercel).
import { promises as fs } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

function repoRoot() {
  // Lokal: apps/dashboard → repo root = ../../
  // Vercel (root = apps/dashboard): ../../ tidak ada → fallback snapshot.
  return path.resolve(process.cwd(), "..", "..");
}

async function readJson(p) {
  try { return JSON.parse(await fs.readFile(p, "utf-8")); } catch { return null; }
}
async function exists(p) { try { await fs.access(p); return true; } catch { return false; } }

export async function loadDashboardData() {
  const repo = repoRoot();
  const sitesDir = path.join(repo, "sites");
  if (await exists(path.join(sitesDir, "_template", "warung.json"))) {
    const sites = [];
    for (const slug of (await fs.readdir(sitesDir)).sort()) {
      if (slug.startsWith("_") || slug.startsWith(".")) continue;
      const dir = path.join(sitesDir, slug);
      if (!(await fs.stat(dir)).isDirectory()) continue;
      const warung = await readJson(path.join(dir, "warung.json"));
      let report = "";
      try { report = await fs.readFile(path.join(dir, "BUILD-REPORT.md"), "utf-8"); } catch {}
      const menuCount = warung ? (warung.menu || []).reduce((n, c) => n + (c.items || []).length, 0) : 0;
      const status = /Status: HIJAU/.test(report) ? "HIJAU" : /Status: GAGAL/.test(report) ? "GAGAL" : "BELUM DIVERIFIKASI";
      sites.push({ slug, name: warung?.name || slug, hours: warung?.hours || "", menuCount, whatsapp: warung?.whatsapp || "", status, report: report.slice(0, 1200) });
    }
    const decisions = [];
    const decDir = path.join(repo, "data/decisions");
    if (await exists(decDir)) {
      const files = (await fs.readdir(decDir)).filter((f) => f.endsWith(".json")).sort().reverse().slice(0, 20);
      for (const f of files) {
        const d = await readJson(path.join(decDir, f));
        if (!d) continue;
        // Normalisasi: Kestra warungforge.decision/v1 -> bentuk tampil dashboard.
        if (d.schema_version === "warungforge.decision/v1") {
          decisions.push({
            ...d,
            slug: d.warung_id, name: d.warung_name, status: "HIJAU", mode: "kestra-live",
            iterations: 1, created_at: d.generated_at,
            prompt: `${d.action_title}: ${d.reason}`,
            decisions: [{ id: d.action, alasan: d.reason, aksi: `${d.action_title} (confidence ${d.confidence})` }],
          });
        } else {
          decisions.push(d);
        }
      }
    }
    const logs = {};
    const logDir = path.join(repo, "logs/cline");
    if (await exists(logDir)) {
      for (const f of (await fs.readdir(logDir)).filter((x) => x.endsWith(".jsonl")).slice(0, 10)) {
        const lines = (await fs.readFile(path.join(logDir, f), "utf-8")).trim().split("\n").filter(Boolean);
        logs[f.replace(/\.jsonl$/, "")] = lines.slice(-40).map((l) => { try { return JSON.parse(l); } catch { return { event: "raw", message: l.slice(0, 200) }; } });
      }
    }
    return { source: "live-repo", generated_at: new Date().toISOString(), sites, decisions, logs };
  }
  // Fallback: snapshot build-time (Vercel)
  const snap = await readJson(path.join(process.cwd(), "public/snapshot.json"));
  if (snap) return { ...snap, source: "snapshot (Vercel — build lokal tidak tersedia)" };
  return { source: "kosong", generated_at: new Date().toISOString(), sites: [], decisions: [], logs: {} };
}
