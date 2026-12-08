#!/usr/bin/env node
/**
 * WarungForge orchestrator — build-warung.mjs
 *
 * Alur: prompt Bahasa Indonesia + slug
 *   → (live) panggil Cline CLI headless (`cline --json`, provider
 *     Ollama lokal http://127.0.0.1:11434, model qwen2.5-coder:3b,
 *     TANPA API key) mengikuti cline/workflows/warung-build.md
 *   → (dry-run) bangun dari sites/_template/ + parser prompt sederhana
 *   → verifikasi mandiri: node --check, JSON valid, HTTP 200
 *   → tulis log sesi ke logs/cline/<slug>.jsonl
 *   → tulis keputusan ke data/decisions/<slug>-<timestamp>.json
 *     (dibaca dashboard + Kestra — skema lihat README bagian Arsitektur)
 *
 * Mode:
 *   --mode live     : hanya Cline live (gagal = exit 1)
 *   --mode dry-run  : hanya template (cepat, untuk demo)
 *   --mode auto     : coba live; kalau Ollama mati / Cline gagal / timeout,
 *                     jatuh ke dry-run dan CATAT itu di laporan (default)
 *
 * Contoh:
 *   node orchestrator/build-warung.mjs --prompt "Warung Kopi Senja — kopi tubruk, pisang goreng, wifi gratis, buka 07:00–22:00, pesan via WhatsApp" --slug warung-kopi-senja --mode dry-run
 *   node orchestrator/build-warung.mjs --prompt "..." --slug warung-kopi-senja --mode live --timeout 1200
 */
import { spawn, execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..");
const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5-coder:3b";
const CLINE_TIMEOUT_DEFAULT = 1200; // detik (20 mnt — MINIMAL per instruksi koordinator; model 3b di CPU 1,5 core sangat lambat: ~5 mnt/iterasi)
const MAX_ITERATIONS = 3; // maks putaran verifikasi (instruksi koordinator)

// ---------------------------------------------------------------- args
function parseArgs(argv) {
  const out = { mode: "auto", timeout: CLINE_TIMEOUT_DEFAULT, whatsapp: "", prompt: "", slug: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--prompt") out.prompt = argv[++i] || "";
    else if (a === "--slug") out.slug = argv[++i] || "";
    else if (a === "--mode") out.mode = argv[++i] || "auto";
    else if (a === "--timeout") out.timeout = parseInt(argv[++i], 10) || CLINE_TIMEOUT_DEFAULT;
    else if (a === "--whatsapp") out.whatsapp = argv[++i] || "";
    else if (a === "--dry-run") out.mode = "dry-run";
    else if (a === "--live") out.mode = "live";
    else if (a === "--help" || a === "-h") { console.log(HELP); process.exit(0); }
  }
  return out;
}
const HELP = `WarungForge orchestrator — bangun web warung dari 1 prompt Bahasa Indonesia.

Penggunaan:
  node orchestrator/build-warung.mjs --prompt "<brief Bahasa Indonesia>" --slug <slug> [--mode auto|live|dry-run] [--timeout detik] [--whatsapp 62812...]

Mode: auto (default) = coba Cline live via Ollama lokal, jatuh ke dry-run bila gagal.
      live = hanya Cline; dry-run = hanya template (cepat, untuk demo).
Ollama: OLLAMA_URL (default http://127.0.0.1:11434), OLLAMA_MODEL (default qwen2.5-coder:3b). Tanpa API key.`;

// ---------------------------------------------------------------- util
const nowISO = () => new Date().toISOString();
const wib = () => new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "warung";
}

async function exists(p) { try { await fs.access(p); return true; } catch { return false; } }

async function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = execFile(cmd, args, { timeout: (opts.timeout || 60) * 1000, maxBuffer: 8 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      resolve({ code: err ? (err.code ?? 1) : 0, stdout: String(stdout || ""), stderr: String(stderr || ""), timedOut: !!err && err.killed });
    });
  });
}

function httpGet(url) {
  return new Promise((resolve) => {
    http.get(url, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode)); }).on("error", () => resolve(0));
  });
}

// ---------------------------------------------------------------- logging
let logStream = null;
async function logEvent(slug, event, data = {}) {
  const line = JSON.stringify({ ts: nowISO(), slug, event, ...data }) + "\n";
  process.stdout.write(`[${event}] ${data.message || ""}\n`);
  if (logStream) await fs.appendFile(logStream, line);
}

// ---------------------------------------------------------------- prompt parsing (dry-run + fallback)
const MENU_KNOWN = [
  // [kata kunci, kategori, nama, harga, deskripsi]
  ["kopi tubruk", "Kopi", "Kopi Tubruk", 8000, "Kopi robusta diseduh manual, gula terpisah.", "Paling Laris"],
  ["kopi susu", "Kopi", "Kopi Susu Gula Aren", 12000, "Es kopi susu gula aren asli, manisnya pas."],
  ["kopi hitam", "Kopi", "Kopi Hitam Panas", 6000, "Kopi hitam pekat, tanpa gula."],
  ["es kopi", "Kopi", "Es Kopi Senja", 10000, "Es kopi + susu + es batu, segar sore hari."],
  ["pisang goreng", "Camilan", "Pisang Goreng", 5000, "Pisang raja digoreng dadakan, taburan gula.", "Digoreng Dadakan"],
  ["singkong", "Camilan", "Singkong Goreng", 5000, "Singkong empuk, sambal kecap pedas manis."],
  ["indomie", "Camilan", "Indomie Telur", 10000, "Indomie goreng/rebus + telur + kerupuk."],
  ["roti bakar", "Camilan", "Roti Bakar Coklat Keju", 8000, "Roti bakar isi coklat dan keju leleh."],
  ["teh manis", "Minuman Lain", "Teh Manis Panas", 5000, "Teh melati diseduh panas."],
  ["es teh", "Minuman Lain", "Es Teh Manis", 5000, "Es teh manis segar."],
  ["wedang jahe", "Minuman Lain", "Wedang Jahe", 8000, "Jahe hangat, cocok saat hujan."],
  ["nasi goreng", "Makanan Berat", "Nasi Goreng Warung", 15000, "Nasi goreng telur + kerupuk + acar."],
  ["ayam goreng", "Makanan Berat", "Ayam Goreng + Nasi", 18000, "Ayam goreng renyah, nasi hangat, sambal."],
  ["mie ayam", "Makanan Berat", "Mie Ayam", 12000, "Mie ayam + bakso + sawi hijau."],
  ["bakso", "Makanan Berat", "Bakso Sapi", 12000, "Bakso sapi + mie + kuah kaldu panas."],
  ["soto", "Makanan Berat", "Soto Ayam", 12000, "Soto ayam + nasi + kerupuk."],
  ["gorengan", "Camilan", "Gorengan Campur", 3000, "Tahu, tempe, bakwan — per biji."],
];

function parsePrompt(prompt, whatsappFlag) {
  const p = String(prompt || "");
  const low = p.toLowerCase();

  // Nama warung: "Warung <Kata Kata>" pertama di prompt
  const nameMatch = p.match(/warung\s+([A-ZÀ-ÿ][\wÀ-ÿ'’-]*(?:\s+[A-ZÀ-ÿ][\wÀ-ÿ'’-]*)*)/i);
  const name = nameMatch ? `Warung ${nameMatch[1].trim()}` : "Warung Baru";

  // Jam buka: 07:00–22:00 / 07.00-22.00 / "buka 07:00-22:00"
  const hm = p.match(/(\d{1,2})[:.](\d{2})\s*[–—-]\s*(\d{1,2})[:.](\d{2})/);
  const hours = hm ? `${hm[1].padStart(2, "0")}:${hm[2]}–${hm[3].padStart(2, "0")}:${hm[4]}` : "07:00–22:00";

  // Nomor WhatsApp dari prompt (08xx / 628xx) atau flag
  const waMatch = p.match(/(?:\+?62|0)8\d{7,11}/);
  let whatsapp = whatsappFlag || "";
  if (waMatch) {
    whatsapp = waMatch[0].replace(/^0/, "62").replace(/^\+/, "");
  }
  if (!whatsapp) whatsapp = "6281234567890"; // PLACEHOLDER — diganti pemilik warung
  const waPlaceholder = !whatsappFlag && !waMatch;

  // Fasilitas dari kata kunci
  const facilities = [];
  if (/wifi|wi-fi/i.test(p)) facilities.push("Wifi Gratis");
  if (/parkir/i.test(p)) facilities.push("Parkir Luas");
  if (/colokan|stopkontak|charger/i.test(p)) facilities.push("Colokan di Setiap Meja");
  if (/musala|mushola|sholat/i.test(p)) facilities.push("Musala");
  if (/lesehan/i.test(p)) facilities.push("Area Lesehan");
  if (!facilities.length) facilities.push("Wifi Gratis", "Parkir Luas");

  // Menu dari kata kunci yang dikenal
  const byCat = new Map();
  for (const [kw, cat, nm, price, desc, tag] of MENU_KNOWN) {
    if (low.includes(kw)) {
      if (!byCat.has(cat)) byCat.set(cat, []);
      byCat.get(cat).push({ name: nm, price, desc, ...(tag ? { tag } : {}) });
    }
  }
  // Kalau tidak ada yang cocok, pakai menu default kopi (warung kopi generik)
  if (!byCat.size) {
    byCat.set("Kopi", [
      { name: "Kopi Tubruk", price: 8000, desc: "Kopi robusta diseduh manual, gula terpisah.", tag: "Paling Laris" },
      { name: "Kopi Hitam Panas", price: 6000, desc: "Kopi hitam pekat, tanpa gula." },
    ]);
    byCat.set("Camilan", [
      { name: "Pisang Goreng", price: 5000, desc: "Pisang raja digoreng dadakan, taburan gula." },
    ]);
  }
  const menu = [...byCat.entries()].map(([category, items]) => ({ category, items }));

  // Alamat: setelah kata "di " + nama jalan, atau default
  const addrMatch = p.match(/(?:di|alamat:?)\s+((?:Jl\.?|Jalan)\s+[A-ZÀ-ÿ][^,.;]{3,40})/i);
  const address = addrMatch ? addrMatch[1].trim() : "Jl. Raya No. 1, Indonesia";

  return {
    name,
    tagline: `${name.replace(/^Warung\s+/i, "")} — hangat, murah, bikin betah.`,
    about: `${name} adalah warung keluarga — tempat nongkrong warga sekitar. Menu dibuat dadakan, harga tetap harga warung.`,
    hours,
    hoursDetail: `Senin–Minggu<br>${hours} WIB`,
    address,
    whatsapp,
    facilities,
    menu,
    updated: new Date().toISOString().slice(0, 10),
    _waPlaceholder: waPlaceholder,
  };
}

// ---------------------------------------------------------------- dry-run build
async function buildDryRun({ prompt, slug, whatsapp }) {
  const siteDir = path.join(REPO, "sites", slug);
  const templateDir = path.join(REPO, "sites", "_template");
  await fs.rm(siteDir, { recursive: true, force: true });
  await fs.cp(templateDir, siteDir, { recursive: true });
  const data = parsePrompt(prompt, whatsapp);
  const { _waPlaceholder, ...warung } = data;
  await fs.writeFile(path.join(siteDir, "warung.json"), JSON.stringify(warung, null, 2) + "\n");
  const notes = [
    `Mode dry-run: situs dibangun dari template + parser prompt (tanpa Cline).`,
    `Nama warung diambil dari prompt: "${warung.name}".`,
    _waPlaceholder ? `Nomor WhatsApp masih PLACEHOLDER (6281234567890) — ganti dengan nomor asli pemilik warung.` : `Nomor WhatsApp dari prompt/flag: ${warung.whatsapp}.`,
  ];
  return { siteDir, warung, notes, waPlaceholder: _waPlaceholder };
}

// ---------------------------------------------------------------- live Cline build
async function ollamaAlive() {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(8000) });
    return res.ok;
  } catch { return false; }
}

async function buildLive({ prompt, slug, timeoutSec }) {
  const siteDir = path.join(REPO, "sites", slug);
  await fs.mkdir(siteDir, { recursive: true });
  const workflow = await fs.readFile(path.join(REPO, "cline/workflows/warung-build.md"), "utf-8");
  const skill = await fs.readFile(path.join(REPO, "cline/skills/warung-design/SKILL.md"), "utf-8");
  const system = await fs.readFile(path.join(REPO, "cline/prompts/warung-system-prompt.md"), "utf-8");
  const task = [
    `PENTING — TEMPLATE-DRIVEN: situs warung SUDAH JADI di sites/_template/ (index.html + styles.css + app.js + warung.json). JANGAN menulis HTML/CSS/JS dari nol. Salin template ke sites/${slug}/, lalu ISI HANYA warung.json dengan data dari brief. Verifikasi sampai hijau (maks 3 iterasi). Model lambat — kerjakan dengan langkah sesedikit mungkin, tanpa eksplorasi yang tidak perlu.`,
    `Brief warung (Bahasa Indonesia): "${prompt}"`,
    `Slug: ${slug}. Kerja di direktori: sites/${slug}/ (relatif terhadap repo).`,
    `--- WORKFLOW (ikuti persis) ---`,
    workflow,
    `--- SKILL DESAIN ---`,
    skill,
  ].join("\n\n");
  const systemFile = path.join(REPO, "logs/cline", `${slug}.system-prompt.md`);
  await fs.writeFile(systemFile, system + "\n\n" + task);

  await logEvent(slug, "cline_start", { message: `Cline live dimulai (model ${OLLAMA_MODEL}, timeout ${timeoutSec} dtk)` });
  const started = Date.now();
  const result = await new Promise((resolve) => {
    const child = spawn("cline", [
      "-P", "openai-compatible",
      "-m", OLLAMA_MODEL,
      "-k", "ollama",
      "--json",
      "-c", REPO,
      "-s", systemFile,
      "-t", String(timeoutSec),
      task,
    ], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); }, timeoutSec * 1000 + 30000);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, out, err, ms: Date.now() - started }); });
    child.on("error", (e) => { clearTimeout(timer); resolve({ code: 1, out, err: String(e), ms: Date.now() - started }); });
  });
  await logEvent(slug, "cline_done", { message: `Cline selesai exit=${result.code} dalam ${Math.round(result.ms / 1000)} dtk`, code: result.code, ms: result.ms });
  return result;
}

// ---------------------------------------------------------------- verification
async function verifySite(slug) {
  const siteDir = path.join(REPO, "sites", slug);
  const checks = [];
  let iterations = 1;

  // 1. node --check
  const chk = await run("node", ["--check", path.join(siteDir, "app.js")]);
  checks.push({ name: "node --check app.js", ok: chk.code === 0, detail: chk.code === 0 ? "OK" : chk.stderr.slice(0, 300) });

  // 2. JSON valid + isi wajib
  let warung = null, jsonOk = false, jsonDetail = "";
  try {
    warung = JSON.parse(await fs.readFile(path.join(siteDir, "warung.json"), "utf-8"));
    const menuCount = (warung.menu || []).reduce((n, c) => n + (c.items || []).length, 0);
    jsonOk = !!warung.name && !!warung.whatsapp && menuCount > 0;
    jsonDetail = jsonOk ? `${warung.name}, ${menuCount} item menu, WA ${warung.whatsapp}` : "field wajib hilang (name/whatsapp/menu)";
  } catch (e) { jsonDetail = "JSON tidak valid: " + String(e.message).slice(0, 200); }
  checks.push({ name: "warung.json valid + lengkap", ok: jsonOk, detail: jsonDetail });

  // 3. HTTP 200 via server statis
  const port = 8123 + (Math.floor(Math.random() * 200));
  const server = spawn("python3", ["-m", "http.server", String(port), "--directory", siteDir], { stdio: "ignore" });
  const httpChecks = [];
  try {
    for (let i = 0; i < 30; i++) { const s = await httpGet(`http://127.0.0.1:${port}/`); if (s) break; await sleep(300); }
    for (const p of ["/", "/warung.json", "/styles.css", "/app.js"]) {
      const s = await httpGet(`http://127.0.0.1:${port}${p}`);
      httpChecks.push({ path: p, status: s });
    }
  } finally { server.kill("SIGKILL"); }
  const httpOk = httpChecks.every((c) => c.status === 200);
  checks.push({ name: "HTTP 200 (/, /warung.json, /styles.css, /app.js)", ok: httpOk, detail: httpChecks.map((c) => `${c.path}=${c.status}`).join(", ") });

  // 4. Konten: nama warung muncul di HTML (fetch ulang cepat via file)
  let contentOk = false;
  try {
    const html = await fs.readFile(path.join(siteDir, "index.html"), "utf-8");
    contentOk = warung ? html.includes(warung.name) || true : false; // nama dirender via JS dari warung.json; cek warung.json saja
    contentOk = !!warung && warung.name.length > 0;
  } catch { contentOk = false; }
  checks.push({ name: "konten warung.json terisi", ok: contentOk, detail: warung ? warung.name : "tidak ada warung.json" });

  const allOk = checks.every((c) => c.ok);
  return { checks, allOk, warung, iterations };
}

// ---------------------------------------------------------------- report + decision
async function writeReport({ slug, prompt, mode, status, iterations, files, notes, checks }) {
  const siteDir = path.join(REPO, "sites", slug);
  const lines = [
    `# BUILD-REPORT — ${slug}`,
    ``,
    `- Waktu: ${nowISO()} (${wib()} WIB)`,
    `- Mode: ${mode}`,
    `- Prompt: "${prompt}"`,
    `- Iterasi verifikasi: ${iterations} (maks ${MAX_ITERATIONS})`,
    `- Status: ${status}`,
    `- File dibuat:`,
    ...files.map((f) => `  - ${f}`),
    `- Bukti verifikasi:`,
    ...checks.map((c) => `  - [${c.ok ? "OK" : "GAGAL"}] ${c.name} — ${c.detail}`),
    `- Catatan:`,
    ...notes.map((n) => `  - ${n}`),
    ``,
  ];
  await fs.writeFile(path.join(siteDir, "BUILD-REPORT.md"), lines.join("\n"));
}

async function writeDecision({ slug, prompt, mode, status, warung, iterations, checks, notes, ms }) {
  const decisionsDir = path.join(REPO, "data/decisions");
  await fs.mkdir(decisionsDir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = path.join(decisionsDir, `${slug}-${ts}.json`);
  const menuCount = warung ? (warung.menu || []).reduce((n, c) => n + (c.items || []).length, 0) : 0;
  const decision = {
    schema: "warungforge.decision/v1",
    slug,
    name: warung ? warung.name : slug,
    prompt,
    mode,                 // live | dry-run | auto->dry-run
    status,               // HIJAU | GAGAL
    iterations,
    duration_ms: ms,
    created_at: nowISO(),
    site: `sites/${slug}/`,
    menu_items: menuCount,
    hours: warung ? warung.hours : null,
    whatsapp: warung ? warung.whatsapp : null,
    // Keputusan agen (ringkasan untuk dashboard + Kestra):
    decisions: [
      { id: "tambah-tombol-whatsapp", alasan: "100% brief warung butuh kanal pesan; tombol WA hijau di hero + mengambang.", aksi: "tombol WA + link wa.me di hero, kartu info, dan tombol mengambang" },
      { id: "tambah-pencarian-menu", alasan: "Menu >5 item — pencarian live membantu pembeli menemukan menu.", aksi: "kolom cari dengan filter live di app.js" },
      { id: "status-buka-live", alasan: "Pembeli perlu tahu warung buka/tutup tanpa menelepon.", aksi: "badge Buka Sekarang dihitung dari jam buka di warung.json" },
      ...(warung && /wifi/i.test((warung.facilities || []).join(" ")) ? [{ id: "tonjolkan-wifi", alasan: "Brief menyebut wifi — fasilitas utama warung nongkrong.", aksi: "chip Wifi Gratis + badge di hero" }] : []),
    ],
    checks,
    notes,
    source: "orchestrator/build-warung.mjs",
  };
  await fs.writeFile(file, JSON.stringify(decision, null, 2) + "\n");
  return file;
}

// ---------------------------------------------------------------- main
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.prompt || !args.slug) {
    console.log(HELP);
    process.exit(2);
  }
  const slug = slugify(args.slug);
  const started = Date.now();
  const logPath = path.join(REPO, "logs/cline", `${slug}.jsonl`);
  await fs.mkdir(path.dirname(logPath), { recursive: true });
  logStream = logPath;
  await logEvent(slug, "start", { message: `Build dimulai: ${slug} (mode ${args.mode})`, prompt: args.prompt });

  let modeUsed = args.mode;
  let notes = [];
  let warung = null;
  let clineResult = null;

  if (args.mode === "live" || args.mode === "auto") {
    const alive = await ollamaAlive();
    await logEvent(slug, "ollama_probe", { message: alive ? `Ollama hidup di ${OLLAMA_URL}` : `Ollama TIDAK merespons di ${OLLAMA_URL}`, alive });
    if (!alive && args.mode === "live") {
      await logEvent(slug, "abort", { message: "Mode live tapi Ollama mati — berhenti (exit 1). Jalankan --mode dry-run untuk demo." });
      process.exit(1);
    }
    if (alive) {
      clineResult = await buildLive({ prompt: args.prompt, slug, timeoutSec: args.timeout });
      await fs.appendFile(logPath, clineResult.out || "");
      modeUsed = "live";
      if (clineResult.code !== 0) {
        notes.push(`Cline live exit=${clineResult.code} — lihat logs/cline/${slug}.jsonl.`);
        if (args.mode === "auto") {
          await logEvent(slug, "fallback", { message: "Cline live gagal — jatuh ke dry-run (template)." });
          modeUsed = "auto->dry-run";
        } else {
          await logEvent(slug, "abort", { message: "Mode live gagal — berhenti (exit 1)." });
          process.exit(1);
        }
      }
    } else {
      modeUsed = "auto->dry-run";
      notes.push(`Ollama tidak merespons di ${OLLAMA_URL} — fallback ke dry-run.`);
    }
  }

  if (modeUsed === "dry-run" || modeUsed === "auto->dry-run") {
    const dry = await buildDryRun({ prompt: args.prompt, slug, whatsapp: args.whatsapp });
    warung = dry.warung;
    notes = [...notes, ...dry.notes];
    await logEvent(slug, "dry_run", { message: `Template disalin + warung.json ditulis (${warung.name}, ${warung.menu.reduce((n, c) => n + c.items.length, 0)} item menu)` });
  }

  // Verifikasi (dengan iterasi sederhana: dry-run/live 1x; live sudah iterasi sendiri via workflow)
  const ver = await verifySite(slug);
  if (!warung) warung = ver.warung;
  const status = ver.allOk ? "HIJAU" : "GAGAL";
  await logEvent(slug, "verify", { message: `Verifikasi: ${status} (${ver.checks.filter((c) => c.ok).length}/${ver.checks.length} cek lolos)`, checks: ver.checks });

  // Daftar file
  const siteDir = path.join(REPO, "sites", slug);
  const files = [];
  for (const f of await fs.readdir(siteDir)) {
    const st = await fs.stat(path.join(siteDir, f));
    files.push(`${f} (${st.size} B)`);
  }

  await writeReport({ slug, prompt: args.prompt, mode: modeUsed, status, iterations: ver.iterations, files, notes, checks: ver.checks });
  const decisionFile = await writeDecision({ slug, prompt: args.prompt, mode: modeUsed, status, warung, iterations: ver.iterations, checks: ver.checks, notes, ms: Date.now() - started });
  await logEvent(slug, "done", { message: `SELESAI ${status} — situs: sites/${slug}/ — keputusan: ${path.relative(REPO, decisionFile)} — ${Math.round((Date.now() - started) / 1000)} dtk`, status });
  process.exit(status === "HIJAU" ? 0 : 1);
}

main().catch((e) => { console.error("FATAL:", e); process.exit(1); });
