# WarungForge: 1 prompt Bahasa Indonesia → web warung LIVE dalam 90 detik — 4 agen otonom, 3 sumber data, 12 keputusan otomatis, 0 baris kode diketik

> **EN (one-liner):** WarungForge turns 1 Indonesian prompt into a LIVE warung web app — Cline CLI builds it, a Kestra AI Agent decides the next feature, Vercel deploys it. 4 autonomous agents, 3 data sources, 0 lines of code typed by the shop owner.

**AI Agents Assemble — WeMakeDevs, 8–14 Des 2026.** Target track:
**Infinity Build ($5.000, Cline CLI)** · **Wakanda Data ($4.000, Kestra AI Agent)** · **Stormbreaker ($2.000, Vercel)** · Captain Code ($1.000, CodeRabbit — opsional).

## Kenapa warung? (angle pembeda)

5 dari ~10 proyek edisi lalu bertema DevOps/incident-response. WarungForge beda:
domain **UMKM Indonesia + Bahasa Indonesia + loop bangun-otomatis** (bukan
monitor-otomatis). Pemilik warung ketik kebutuhan sehari-hari — "buatkan website
warung kopi saya, ada menu + harga + tombol pesan WhatsApp" — dan dapat web app
lengkap: menu + harga Rp, tombol WhatsApp, jam buka live, pencarian menu.

## Arsitektur — loop sense → decide → build → deploy

```
Pemilik warung ──prompt ID──▶ Dashboard (Next.js)
        │                          │  POST /api/build
        │                          ▼
        │                   Orchestrator (Node.js)
        │                          │  cline --json (headless)
        │                          ▼
        │              Cline CLI + workflow/skill/hook kustom
        │              (template-driven: isi sites/_template/)
        │                          │  verifikasi: node --check + JSON + HTTP 200
        │                          ▼
        │                   sites/<slug>/ + BUILD-REPORT.md
        │                          │
        │                   data/decisions/<slug>-<ts>.json
        │                          ▲
        │                   Kestra AI Agent (Builder B, kestra/)
        │                   sense 3 sumber → decide fitur berikut → picu Cline
        │
        └─────────────── Vercel deploy (dashboard) ◀── review CodeRabbit
```

- **Sense** — Kestra merangkum 3 sumber: analitik kunjungan, cuaca BMKG, harga/tren pasar (lihat `docs/KESTRA.md`).
- **Decide** — Kestra AI Agent (Ollama lokal, tanpa API key) memutuskan fitur berikutnya, mis. "tambah banner promo hujan karena hujan 3 hari ke depan".
- **Build** — Cline CLI headless (`cline --json`) mengikuti `cline/workflows/warung-build.md`, memakai `cline/skills/warung-design/`, dijaga `cline/hooks/` (blokir `rm -rf` di luar `sites/`).
- **Deploy** — dashboard Next.js di Vercel; situs warung statis (HTML+CSS+JS, tanpa build step).
- **Review** — CodeRabbit di repo (opsional, butuh install GitHub App).

## Cara menjalankan

### Prasyarat
- Node.js 20+ · Python 3 (server statis verifikasi) · Ollama lokal + model `qwen2.5-coder:3b` (untuk mode live; tanpa API key).
- Cline CLI 3.x: `npm i -g cline`, lalu:
  ```bash
  cline auth -p openai-compatible -m qwen2.5-coder:3b -b http://127.0.0.1:11434/v1 -k ollama
  ```

### 1. Dashboard (Next.js)
```bash
cd apps/dashboard
npm install
npm run dev      # http://localhost:3000
npm run build    # build hijau; snapshot data ikut ter-generate
```
Form "Buat Warung Baru" → daftar warung + status → panel "Keputusan Agen" → log Cline per build. Preview situs: tombol "Lihat Situs ↗" (lokal via `/api/site/<slug>/`).

### 2. Orchestrator — bangun 1 warung dari terminal
```bash
node orchestrator/build-warung.mjs --prompt "Warung Kopi Senja — kopi tubruk, pisang goreng, wifi gratis, buka 07:00–22:00, pesan via WhatsApp" --slug warung-kopi-senja --mode dry-run
node orchestrator/build-warung.mjs --prompt "..." --slug warung-kopi-senja --mode live --timeout 1200
```
Mode: `dry-run` (template + parser prompt, ~2 dtk) · `live` (Cline + Ollama, 15–30 mnt di CPU VM) · `auto` (coba live, jatuh ke dry-run bila gagal — **selalu dilabeli jujur** `auto->dry-run` di laporan). Output: `sites/<slug>/`, `sites/<slug>/BUILD-REPORT.md`, `logs/cline/<slug>.jsonl`, `data/decisions/<slug>-<ts>.json`.

### 3. Cline (workflow / skill / hook / prompt)
```bash
# Self-test hook (tanpa Cline): 5 blokir + 2 allow yang benar
node cline/hooks/pre-tool-use-block-dangerous.mjs < /dev/null
```

### 4. Kestra — lihat `docs/KESTRA.md` (Builder B)

## Contoh nyata — Warung Kopi Senja
- Situs: [`sites/warung-kopi-senja/`](sites/warung-kopi-senja/) — kopi tubruk Rp 8.000, pisang goreng Rp 5.000, wifi gratis, buka 07:00–22:00, tombol WhatsApp.
- Laporan: [`sites/warung-kopi-senja/BUILD-REPORT.md`](sites/warung-kopi-senja/BUILD-REPORT.md)
- Screenshot: [`shots/warung-kopi-senja-desktop.png`](shots/warung-kopi-senja-desktop.png), [`shots/warung-kopi-senja-mobile.png`](shots/warung-kopi-senja-mobile.png) (390px, badge "Tutup" benar — diambil 23:24 WIB, di luar jam buka).
- Screenshot dashboard: [`shots/dashboard-desktop.png`](shots/dashboard-desktop.png), [`shots/dashboard-mobile.png`](shots/dashboard-mobile.png).

## VERIFIKASI (semua dijalankan di VM, 8 Des 2026 — bukan klaim tanpa bukti)

| # | Perintah | Hasil |
|---|---|---|
| 1 | `curl http://127.0.0.1:11434/api/generate -d '{"model":"qwen2.5-coder:3b","prompt":"Reply with exactly: OLLAMA_OK"}'` | `OLLAMA_OK` (17 dtk; CPU). Catatan: instalasi Ollama di VM ini tadinya tidak lengkap (`llama-server` + symlink `.so` hilang dari ekstraksi) — diperbaiki dengan mengekstrak ulang file yang hilang dari `tools/ollama.tar.zst`. |
| 2 | `cline auth -p openai-compatible -m qwen2.5-coder:3b -b http://127.0.0.1:11434/v1 -k ollama` | `Provider configured: openai-compatible (qwen2.5-coder:3b)` |
| 3 | `node orchestrator/build-warung.mjs --prompt "Warung Kopi Senja …" --slug warung-kopi-senja --mode dry-run` | `SELESAI HIJAU — 4/4 cek lolos — 2 dtk` |
| 4 | `node --check sites/warung-kopi-senja/app.js` + `python3 -m json.tool sites/warung-kopi-senja/warung.json` | exit 0, JSON valid |
| 5 | `python3 -m http.server` + `curl` ke `/`, `/warung.json`, `/styles.css`, `/app.js` | semua `HTTP 200` |
| 6 | Screenshot chrome-headless-shell 390×844 + 1280×900 | render cantik, badge buka/tutup live benar |
| 7 | `node cline/hooks/pre-tool-use-block-dangerous.mjs < /dev/null` | `rm -rf /` BLOCK, `rm -rf ~/workspace` BLOCK, `git push` BLOCK, `rm -rf sites/<slug>` ALLOW, `node --check …` ALLOW |
| 8 | `cd apps/dashboard && npm run build` | hijau — 4 routes (`/`, `/api/build`, `/api/site/[slug]/[[...path]]`), First Load JS 88,5 kB |
| 9 | `npm run dev` + `curl localhost:3000/` | `200`, memuat "Warung Kopi Senja", "Keputusan Agen", "Log Cline CLI" |
| 10 | `POST /api/build` (dry-run, slug `warung-nasi-goreng-pak-budi`) | `{"started":true}` lalu `GET /api/build?slug=…` → `status: done`, decision `HIJAU` (956 ms) — warung tes sudah dihapus sesudahnya |
| 11 | Cline live (`cline --json`, hello.py, timeout 600 dtk) | **TIDAK SELESAI dalam 600 dtk** (exit 124, 0 byte output; proses sisa di-kill manual). Model 3b di CPU shared 1,5 core: ~5 mnt/iterasi. → timeout build minimal 20 mnt, workflow template-driven, maks 3 iterasi. |
| 12 | Cline live contoh warung (`warung-kopi-senja-live`, timeout 1800 dtk, 8 Des 23:29 WIB) | **GAGAL — 0 byte output dalam 28 mnt**, lalu runtime/VM restart ~23:57 membunuh prosesnya (2 mnt sebelum timeout). `llama-server` aktif terus (115–119% CPU) tapi iterasi pertama tidak pernah selesai. Ollama di-restart sesudahnya dan kembali menjawab `OLLAMA_OK`. Lihat `apps/dashboard/NOTES-BLOKIR.md` §4. |

**Yang BELUM jalan (jujur):** build Cline **live** end-to-end belum pernah selesai di VM ini — dua percobaan (hello.py 600 dtk; `warung-kopi-senja-live` 1800 dtk, 28 mnt jalan, 0 byte output, mati kena restart runtime) membuktikan iterasi pertama tidak selesai dalam 30 menit. Opsi berikut butuh putusan koordinator: timeout 60+ mnt sebagai job latar semalaman, atau potong prompt jauh lebih pendek, atau terima dry-run sebagai mode utama demo. Model `qwen2.5-coder:1.5b` tidak tersedia (pull gagal — registry timeout via proxy); hanya `3b` yang dipakai. Deploy Vercel belum dilakukan (butuh akun — koordinator). Video demo 2 menit belum direkam (butuh koordinator).

## Struktur repo
```
apps/dashboard/        Next.js (App Router, vanilla CSS) — form prompt, daftar warung, keputusan agen, log Cline
cline/
  workflows/warung-build.md   workflow Cline: brief → template → verifikasi → iterasi (maks 3) → BUILD-REPORT
  skills/warung-design/       palet "Senja Warung", tipografi, struktur menu, harga Rp
  hooks/                      PreToolUse: blokir rm -rf / git push di luar sites/
  prompts/                    system prompt Bahasa Indonesia
orchestrator/build-warung.mjs Node.js: panggil Cline headless → log JSONL → verifikasi → decision JSON
sites/_template/       template warung (menu, harga Rp, WA, jam buka live, pencarian)
sites/warung-kopi-senja/  contoh nyata (dry-run, HIJAU, ter-screenshot)
data/decisions/        keputusan agen (JSON, dibaca dashboard + Kestra)
kestra/                Kestra AI Agent (Builder B)
docs/                  docs Kestra + lainnya (Builder B)
```

## Lisensi
MIT — WarungForge, GEMMA WORKS, 2026.
