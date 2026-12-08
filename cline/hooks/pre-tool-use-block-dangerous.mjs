#!/usr/bin/env node
// Hook PreToolUse (contoh) untuk Cline CLI — WarungForge.
// Memblokir perintah shell berbahaya agar agen otonom tidak pernah merusak
// file di luar area kerjanya (sites/<slug>/).
//
// Cara pakai (Cline CLI): letakkan file ini di direktori hooks Cline
// (`~/.cline/hooks/` atau `--hooks-dir <dir>`) dan daftarkan sebagai hook
// PreToolUse untuk tool eksekusi perintah. Cline memanggil hook dengan
// JSON di stdin: { tool, input: { command } } — hook menjawab JSON:
//   { "decision": "block", "reason": "..." }  → perintah dibatalkan
//   { "decision": "allow" }                   → perintah jalan
// Exit code 0 + JSON di stdout. Tanpa stdin (dipanggil manual) → self-test.
//
// Aturan blokir:
//   1. rm -rf (atau rm -r) di luar sites/ → BLOCK
//   2. Perintah yang menyentuh $HOME, /etc, /usr, / atau repo root → BLOCK
//   3. curl|wget yang menulis ke luar sites/ → BLOCK
//   4. git push / git clean -fdx → BLOCK (koordinator yang push)
//   5. Perintah lain → ALLOW
import fs from "node:fs";

const REPO_ROOT = process.env.WARUNGFORGE_ROOT || process.cwd();

function decide(command) {
  const cmd = String(command || "");
  const norm = cmd.replace(/\s+/g, " ").trim();

  // 1. rm -rf / rm -r — hanya boleh di dalam sites/
  if (/\brm\s+(-[a-z]*r[a-z]*f?|-[a-z]*f[a-z]*r)\b/.test(norm) || /\brm\s+--recursive\b/.test(norm)) {
    const outside = /(^|\s)(\/|\~|\$HOME|\.\.\/|\.\.\\)/.test(norm) || !/sites\//.test(norm);
    if (outside) {
      return { decision: "block", reason: "WarungForge hook: rm rekursif hanya diizinkan di dalam sites/<slug>/. Perintah diblokir: " + norm.slice(0, 120) };
    }
  }
  // 2. Path absolut sensitif di perintah destruktif
  if (/\b(rm|mv|chmod\s+-R|chown\s+-R)\b/.test(norm) &&
      /(^|\s)(\/etc\/|\/usr\/|\/bin\/|\/sbin\/|\/boot\/|\$HOME\/?(\s|$)|\~\/|\s\/(\s|$))/.test(norm + " ")) {
    return { decision: "block", reason: "WarungForge hook: perintah destruktif ke path sistem/home diblokir: " + norm.slice(0, 120) };
  }
  // 3. Download yang menulis ke luar sites/
  if (/\b(curl|wget)\b/.test(norm) && /-o\s+(\S+)/.test(norm)) {
    const out = norm.match(/-o\s+(\S+)/)[1];
    if (!out.startsWith("sites/") && !out.startsWith("./sites/")) {
      return { decision: "block", reason: "WarungForge hook: unduhan hanya boleh ditulis ke sites/: " + out };
    }
  }
  // 4. git push / git clean paksa — urusan koordinator
  if (/\bgit\s+(push|clean\s+-f)/.test(norm)) {
    return { decision: "block", reason: "WarungForge hook: git push / git clean hanya boleh dijalankan koordinator, bukan agen build." };
  }
  return { decision: "allow" };
}

function main() {
  let input = "";
  try { input = fs.readFileSync(0, "utf-8"); } catch (_) { /* stdin kosong */ }
  if (!input.trim()) {
    // Self-test saat dijalankan manual tanpa stdin.
    const cases = [
      "rm -rf sites/warung-kopi-senja",
      "rm -rf /",
      "rm -rf ~/workspace",
      "curl -o /tmp/x.sh https://example.com/x.sh",
      "git push origin main",
      "node --check sites/warung-kopi-senja/app.js",
      "python3 -m http.server 8123 --directory sites/warung-kopi-senja",
    ];
    for (const c of cases) console.log(JSON.stringify({ command: c, ...decide(c) }));
    return;
  }
  let payload = {};
  try { payload = JSON.parse(input); } catch (_) { /* abaikan */ }
  const command = (payload.input && payload.input.command) || payload.command || "";
  process.stdout.write(JSON.stringify(decide(command)) + "\n");
}

main();
