// WarungForge dashboard — snapshot build-time.
// Menyalin metadata situs + keputusan agen ke public/snapshot.json agar
// deploy Vercel tetap menampilkan data nyata walau ../../sites tidak ikut
// ter-deploy (root Vercel = apps/dashboard). Dijalankan otomatis oleh
// `npm run build` (prebuild). Tidak pernah menghapus sumber.
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(__dirname, "..");
const REPO = path.resolve(APP, "..", "..");

async function readJson(p) {
  try { return JSON.parse(await fs.readFile(p, "utf-8")); } catch { return null; }
}
async function exists(p) { try { await fs.access(p); return true; } catch { return false; } }

async function main() {
  const snapshot = { generated_at: new Date().toISOString(), sites: [], decisions: [], logs: {} };

  const sitesDir = path.join(REPO, "sites");
  if (await exists(sitesDir)) {
    for (const slug of (await fs.readdir(sitesDir)).sort()) {
      if (slug.startsWith("_") || slug.startsWith(".")) continue;
      const dir = path.join(sitesDir, slug);
      if (!(await fs.stat(dir)).isDirectory()) continue;
      const warung = await readJson(path.join(dir, "warung.json"));
      let report = "";
      try { report = (await fs.readFile(path.join(dir, "BUILD-REPORT.md"), "utf-8")).slice(0, 1200); } catch {}
      const menuCount = warung ? (warung.menu || []).reduce((n, c) => n + (c.items || []).length, 0) : 0;
      const status = /Status: HIJAU/.test(report) ? "HIJAU" : /Status: GAGAL/.test(report) ? "GAGAL" : "BELUM DIVERIFIKASI";
      snapshot.sites.push({ slug, name: warung?.name || slug, hours: warung?.hours || "", menuCount, whatsapp: warung?.whatsapp || "", status, report });
    }
  }

  const decDir = path.join(REPO, "data/decisions");
  if (await exists(decDir)) {
    const files = (await fs.readdir(decDir)).filter((f) => f.endsWith(".json")).sort().reverse().slice(0, 20);
    for (const f of files) {
      const d = await readJson(path.join(decDir, f));
      if (d) snapshot.decisions.push(d);
    }
  }

  const logDir = path.join(REPO, "logs/cline");
  if (await exists(logDir)) {
    for (const f of (await fs.readdir(logDir)).filter((x) => x.endsWith(".jsonl")).slice(0, 10)) {
      const lines = (await fs.readFile(path.join(logDir, f), "utf-8")).trim().split("\n").filter(Boolean);
      snapshot.logs[f.replace(/\.jsonl$/, "")] = lines.slice(-40).map((l) => { try { return JSON.parse(l); } catch { return { event: "raw", message: l.slice(0, 200) }; } });
    }
  }

  await fs.mkdir(path.join(APP, "public"), { recursive: true });
  await fs.writeFile(path.join(APP, "public/snapshot.json"), JSON.stringify(snapshot, null, 2));
  console.log(`snapshot: ${snapshot.sites.length} warung, ${snapshot.decisions.length} keputusan, ${Object.keys(snapshot.logs).length} log → public/snapshot.json`);
}
main();
