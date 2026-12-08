# Workflow: warung-build (Cline CLI, headless)

> Dipakai oleh `orchestrator/build-warung.mjs` via `cline --json`.
> Bahasa kerja: **Bahasa Indonesia**. Target: web app warung/UMKM statis
> (HTML+CSS+JS, tanpa build step) di `sites/<slug>/`.

## 1. Terima brief
- Input: satu prompt Bahasa Indonesia + `slug` (huruf kecil, strip, tanpa spasi).
- Ekstrak dari prompt: **nama warung, jenis usaha, daftar menu + harga (Rp),
  jam buka, nomor WhatsApp, alamat, fasilitas** (wifi, parkir, dll).
- Yang tidak disebut di prompt: isi dengan nilai wajar khas warung Indonesia,
  JANGAN bertanya balik, JANGAN berhenti. (Mode headless = tanpa interaksi.)

## 2. Scaffold dari template — TEMPLATE-DRIVEN, JANGAN tulis dari nol
- Salin `sites/_template/` → `sites/<slug>/` (index.html, styles.css, app.js).
  Template SUDAH jadi dan SUDAH cantik — tugasmu hanya MENGISI datanya.
- Edit **hanya** `sites/<slug>/warung.json`: nama, tagline, about, jam, alamat,
  nomor WhatsApp (format internasional tanpa `+`, mis. `6281234567890`),
  fasilitas, dan daftar menu lengkap dari brief.
- Jangan ubah struktur HTML/CSS/JS kecuali brief meminta fitur yang tidak ada
  di template (mis. galeri foto, form reservasi) — tambah seperlunya saja,
  dan HANYA sesudah warung.json terisi + terverifikasi hijau.
- Harga SELALU angka (tanpa "Rp", tanpa titik) di `warung.json`; format Rp
  ditangani `app.js` (`toLocaleString("id-ID")`).
- Ikuti `cline/skills/warung-design/SKILL.md` untuk warna, tipografi,
  dan struktur menu.

## 3. Verifikasi sendiri (WAJIB, sebelum mengaku selesai)
Jalankan berurutan, catat hasilnya:
1. `node --check sites/<slug>/app.js` — harus exit 0.
2. `python3 -m json.tool sites/<slug>/warung.json` — JSON harus valid.
3. Jalankan server statis: `python3 -m http.server 8123 --directory sites/<slug>/`
   (background), lalu `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8123/`
   — harus `200`. Cek juga `/warung.json` dan `/styles.css` = 200.
4. Cek konten: `curl -s http://127.0.0.1:8123/` mengandung nama warung;
   `curl -s http://127.0.0.1:8123/warung.json` mengandung `"whatsapp"`.
5. Matikan server sesudah cek.

## 4. Iterasi sampai hijau
- Satu kegagalan = satu iterasi: perbaiki penyebabnya, ulang langkah 3 dari awal.
- Maksimal **3 iterasi**. Kalau masih merah sesudah 3 iterasi: tulis
  BUILD-REPORT.md dengan status `GAGAL`, sebutkan error terakhir persis,
  dan berhenti — JANGAN mengarang bahwa build berhasil.
- Jangan pernah mengubah file di luar `sites/<slug>/`.

## 5. Tulis BUILD-REPORT.md
Di `sites/<slug>/BUILD-REPORT.md`, format:
```markdown
# BUILD-REPORT — <Nama Warung> (<slug>)
- Waktu: <ISO 8601, WIB>
- Mode: cline-live | dry-run
- Prompt: "<prompt asli, satu baris>"
- Iterasi verifikasi: <n> (maks 3)
- Status: HIJAU | GAGAL
- File dibuat: <daftar file + ukuran byte>
- Bukti: node --check OK; warung.json valid; HTTP 200 (/, /warung.json, /styles.css)
- Catatan: <apa yang diasumsikan dari prompt, maks 3 butir>
```

## Larangan
- DILARANG `rm -rf` di luar `sites/<slug>/` (hook PreToolUse memblokirnya).
- DILARANG memakai API key / kredensial / layanan berbayar.
- DILARANG mengarang screenshot atau output perintah yang tidak dijalankan.
