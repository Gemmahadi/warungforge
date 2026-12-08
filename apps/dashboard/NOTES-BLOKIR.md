# NOTES-BLOKIR — WarungForge (Builder A, 8 Des 2026)

Catatan jujur tentang apa yang terblokir / lambat, dan bagaimana desain
menyesuaikan. Bukan alasan — ini batasan terukur.

## 1. Cline + Ollama lokal SANGAT LAMBAT di VM ini (terukur)
- **Fakta:** `cline --json` untuk tugas sepele (buat `hello.py`) **tidak selesai
  dalam 600 detik** (exit 124, output 0 byte). Proses Cline sisa harus di-kill
  manual (PID 33847, sudah berjalan 10+ menit tanpa output).
- **Penyebab:** model `qwen2.5-coder:3b` jalan di CPU shared 1,5 core; 1 iterasi
  agen ≈ 5 menit (temuan koordinator). `curl /api/generate` untuk 10 token
  saja butuh 17 detik.
- **Penyesuaian desain (sudah diterapkan):**
  - Timeout per build minimal 20 menit (`CLINE_TIMEOUT_DEFAULT = 1200` dtk;
    run live contoh memakai 1800 dtk).
  - Workflow **template-driven**: model hanya mengisi `warung.json`, bukan
    menulis HTML/CSS/JS dari nol (`cline/workflows/warung-build.md` §2).
  - Iterasi verifikasi maks **3** (dari 5).
  - Mode `--dry-run` / `auto->dry-run` selalu dilabeli jujur di BUILD-REPORT
    dan decision JSON — tidak pernah diklaim sebagai hasil Cline live.

## 2. Model qwen2.5-coder:1.5b TIDAK TERSEDIA
- Pull gagal (registry timeout via proxy); `cline` menjawab
  `model 'qwen2.5-coder:1.5b' not found`. Jangan andalkan 1.5b sebagai fallback.
  Satu-satunya model yang dipakai: `qwen2.5-coder:3b` (sudah ter-pull, 1,9 GB).

## 3. Instalasi Ollama di VM tadinya TIDAK LENGKAP (sudah diperbaiki)
- `ollama serve` jalan, tapi `generate` gagal: `llama-server binary not found`,
  lalu `exit status 127` (shared library hilang).
- Penyebab: ekstraksi `tools/ollama.tar.zst` tidak lengkap — hilang
  `lib/ollama/llama-server`, semua `libggml*/libllama*/libmtmd*/libgomp*`,
  dan 11 symlink `.so.1`.
- Perbaikan (8 Des 06:0x WIB): ekstrak ulang hanya file yang hilang dari
  tarball (via Python `zstandard` + `tarfile`), buat 11 symlink `.so.1`.
  Sesudah itu `generate` → `OLLAMA_OK`.

## 4. Build Cline live contoh warung BELUM selesai — 2 bukti gagal (dalam proses → GAGAL)
- Percobaan 1 (hello.py, 8 Des 06:18 WIB): `cline --json` timeout 600 dtk,
  exit 124, **0 byte output**; proses Cline sisa (PID 33847) harus di-kill manual.
- Percobaan 2 (`warung-kopi-senja-live`, 8 Des 23:29 WIB, timeout 1800 dtk):
  Cline jalan 28 menit, `llama-server` aktif terus (115–119% CPU, 23 mnt CPU
  time) tapi **0 byte output JSON dan 0 file ditulis** sampai runtime/VM
  restart ~23:57 WIB membunuh prosesnya (2 menit sebelum timeout 30 mnt).
  Log mentah: `logs/cline/warung-kopi-senja-live.jsonl` (hanya 3 baris event
  orchestrator: start, ollama_probe, cline_start).
- Kesimpulan terukur: Cline + qwen2.5-coder:3b di VM ini **tidak menyelesaikan
  satu iterasi pun dalam 28–30 menit** — bukan soal timeout, melainkan
  throughput generasi (prompt sistem+workflow+skill ~8 KB membuat iterasi
  pertama sangat panjang). Opsi berikut (butuh putusan koordinator): (a) naikkan
  timeout ke 60+ menit dan biarkan jalan sebagai job latar semalaman;
  (b) potong prompt sistem/workflow jadi jauh lebih pendek; (c) terima
  dry-run/template sebagai mode utama demo dan klaim live hanya bila satu run
  penuh terbukti selesai.
- Contoh kanonik `sites/warung-kopi-senja/` dibangun via **dry-run** (HIJAU,
  4/4 cek, ter-screenshot) — dilabeli `dry-run` di BUILD-REPORT-nya, bukan
  diklaim sebagai hasil Cline live. Folder kosong `sites/warung-kopi-senja-live/`
  sudah dihapus sesudah restart (artefak run yang mati).

## 5. Vercel belum terhubung
- Connector Vercel: `not_connected`. Deploy dashboard ke Vercel butuh
  koordinator/Adi (buat/hubungkan akun). Dashboard sudah `npm run build`
  hijau dan siap deploy (snapshot build-time di `scripts/snapshot.mjs` agar
  data tetap tampil di Vercel).

## 6. Bukan blokir, tapi dicatat
- `pkill -f` dengan pola yang muncul di command shell sendiri membunuh shell
  itu (kena 2x saat mematikan server tes) — pakai PID file untuk kill.
- `sites/warung-kopi-senja-live/` (hasil run live) adalah artefak proses —
  koordinator yang putuskan apakah dipertahankan atau dihapus sesudah run
  selesai.
