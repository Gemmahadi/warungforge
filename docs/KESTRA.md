# WarungForge — Kestra (track Wakanda Data $4.000)

Kestra 2.1.0 standalone (tanpa Docker, tanpa Postgres) menjalankan 2 flow di
namespace `warungforge`:

| Flow | Tugas |
|---|---|
| `warung-decide` | **Utama.** Ambil cuaca LIVE BMKG + baca analitik warung + harga bahan pokok → `AIAgent` (Ollama lokal `qwen2.5-coder:3b`, tanpa API key) meringkas ketiganya dan MEMUTUSKAN 1 aksi konkret → tulis `data/decisions/<tanggal>-<warung>.json`. |
| `warung-ingest` | Pendukung. Bangun 1 baris analitik harian per warung (seeded tanggal+warung = idempotent) dan gabungkan ke `data/analytics/<warung>.json` (jendela 7 hari terakhir). |

## 1. Menjalankan Kestra lokal

```bash
bash kestra/setup-kestra.sh start    # start + tunggu UI sehat
bash kestra/setup-kestra.sh status   # cek jalan + API merespons
bash kestra/setup-kestra.sh stop     # hentikan
```

Yang dilakukan skrip:

- `JAVA_HOME` = JDK 25 lokal (`../../tools/jdk-25.0.5.1+2`). **Kestra 2.1.0
  WAJIB Java 25** (class file 69.0) — JDK 21 gagal `UnsupportedClassVersionError`.
  JDK 25 sudah diunduh ke `tools/` (Temurin 25.0.5.1+2, dari Adoptium).
- Heap kecil: `-Xmx768m -Xms256m` (RAM VM ~8 GB, berbagi dengan Ollama + agen lain).
- `-Djava.net.preferIPv4Stack=true` — **wajib**: loopback Java IPv6 rusak di VM ini;
  tanpa ini worker gRPC gagal konek ke controller (`DEADLINE_EXCEEDED`, lalu server shutdown).
- Config `kestra/application.yml` (via `MICRONAUT_CONFIG_FILES`):
  repository + queue **H2 embedded**, storage lokal `./data/storage`. Tanpa Postgres.
- Basic-auth (Kestra 2.1 menolak API anonim): `admin@kestra.io` / `Kestra123`
  (kredensial demo lokal saja). **Syarat password Kestra 2.x: min 8 karakter +
  1 huruf besar + 1 huruf kecil + 1 angka** — password `kestra` (6 karakter)
  DITOLAK diam-diam (semua API tetap 401).
- Proxy egress: skrip menerjemahkan `https_proxy` env ke `-Dhttps.proxyHost/Port/User/Password`
  agar JVM bisa mengunduh plugin dari Maven Central (tanpa ini install plugin gagal 0 byte).
- Data server di `kestra/.kestra-home/` (di-ignore git): H2 DB + storage + `kestra.log`.
- UI: http://127.0.0.1:8080/ (login basic-auth di atas). API: `http://127.0.0.1:8080/api/v1/main/...`
  (tenant OSS = `main`).

## 2. Plugin yang terpasang

Server bawaan hanya punya plugin `core`. Dua plugin di-install lewat API
(`POST /api/v1/plugins/install`, job `0061ae97-ce35-468a-81be-64622d559c6d`, SUCCEEDED):

- `io.kestra.plugin:plugin-ai:2.9.2` → `io.kestra.plugin.ai.agent.AIAgent` +
  `io.kestra.plugin.ai.provider.Ollama`.
- `io.kestra.plugin:plugin-script-shell:1.18.9` → `io.kestra.plugin.scripts.shell.Commands`.

Cek: `GET /api/v1/plugins` (auth basic). Bila Kestra di-start ulang di mesin baru,
install ulang dua plugin ini (atau jalankan `detect` + `install` — lihat §5).

## 3. Import flow + trigger eksekusi

Via API (auth basic `admin@kestra.io:Kestra123`):

```bash
# Import (baru) / update (PUT, bila sudah ada — POST ulang = 409):
curl -u 'admin@kestra.io:Kestra123' -X POST http://127.0.0.1:8080/api/v1/main/flows \
  -H 'Content-Type: application/x-yaml' --data-binary @kestra/flows/warung-decide.yaml
curl -u 'admin@kestra.io:Kestra123' -X PUT  http://127.0.0.1:8080/api/v1/main/flows/warungforge/warung-decide \
  -H 'Content-Type: application/x-yaml' --data-binary @kestra/flows/warung-decide.yaml

# Trigger (input sebagai multipart form fields; default terisi bila dikosongkan):
curl -u 'admin@kestra.io:Kestra123' -X POST \
  http://127.0.0.1:8080/api/v1/main/executions/warungforge/warung-decide \
  -F warung_id=kopi-gambir -F date=2026-12-08

# Status eksekusi:
curl -u 'admin@kestra.io:Kestra123' http://127.0.0.1:8080/api/v1/main/executions/<execution-id>

# Output satu task (mis. jsonOutput agen):
curl -u 'admin@kestra.io:Kestra123' \
  http://127.0.0.1:8080/api/v1/main/outputs/tasks/<execution-id>/<taskRunId>

# Log eksekusi:
curl -u 'admin@kestra.io:Kestra123' http://127.0.0.1:8080/api/v1/main/logs/<execution-id>
```

Via UI: buka http://127.0.0.1:8080/ui/ → Flows → `warungforge` → Execute →
isi `warung_id` / `date` → Run. Log + output tiap task terlihat di halaman Execution.

Jadwal otomatis (sudah di flow): `warung-ingest` tiap 06:00 WIB,
`warung-decide` tiap 07:00 WIB (trigger `Schedule`, zona `Asia/Jakarta`).

## 4. Bukti eksekusi (8 Des 2026, VM hackathon)

### `warung-ingest` — SUCCESS
- Eksekusi `3Qa1mv2xhB1Q9sxdlKwXwV` (rev 2): `generate_analytics` SUCCESS +
  `log_ingest` SUCCESS. File `data/analytics/*.json` ter-update ke periode
  2026-12-02 s.d. 2026-12-08 (baris 8 Des: kopi-gambir 215 kunjungan,
  soto-tebet 156, bakso-cikini 302).

### `warung-decide` — SUCCESS end-to-end
- Eksekusi **`3WDTmvGuvCYRyPrXzCtCmh`** (flow rev 4): **SUCCESS, durasi PT7M15.9S**
  - `fetch_weather` SUCCESS (1,8 dtk) — cuaca LIVE BMKG, lihat bawah.
  - `build_prompt` SUCCESS (0,4 dtk).
  - `decide` (AIAgent) SUCCESS (7 mnt 11 dtk) — tokenUsage 641 in / 143 out,
    `finishReason: STOP`, `modelName: qwen2.5-coder:3b`, `requestDuration: 431395 ms`.
  - `save_decision` SUCCESS (1,2 dtk) — menulis `data/decisions/2026-12-08-kopi-gambir.json`.
  - `log_decision` SUCCESS.
- Keputusan yang dihasilkan (agen, bukan skrip):
  `action: tambah_banner_promo_hujan`, `confidence: 0.8`,
  alasan: "Hujan mungkin mengurangi kunjungan dan pembelian, jadi menambahkan
  banner promo hujan dapat meningkatkan penjualan."
  (`evidence_notes` agen: "Cuaca BMKG LIVE menunjukkan 18 slot hujan 22 slot 3-jam ke depan.")
- Konsistensi angka (dicek dari file sumber): visits 1381 = 1381,
  `whatsapp_click_rate_pct` 3.26 = 3.26, bounce 64.9 = 64.9. ✅

### Yang JUGA terbukti di perjalanan (eksekusi gagal — dicatat jujur)
- `1sSzjpID3kFEzGE5EMlJYd`: `decide` SUCCESS (agen menjawab JSON valid,
  163 token / 143 dtk) tapi `save_decision` FAILED — flow membaca
  `outputs['decide']['textOutput']` yang TIDAK ADA bila `responseFormat: JSON`
  dipakai (output-nya `jsonOutput`). → Diperbaiki di rev 4 (baca `jsonOutput` field-per-field).
- `6yb9yuidWe8XvpN0KxWgBq`: `decide` FAILED setelah timeout PT10M (tanpa
  `responseFormat`, model meracau sampai 1024 token di CPU 1,5 core) → lalu di-KILL.
  → `responseFormat: JSON` DIPERTAHANKAN (alasan: output pendek + berhenti cepat).
  Pelajaran: **1 call agen per eksekusi, prompt ringkas, maxToken 768, timeout 10 menit.**

## 5. Provider Ollama (tanpa API key)

- Server: `http://127.0.0.1:11434` (binary `tools/ollama/bin/ollama serve`,
  sudah jalan; model `qwen2.5-coder:3b` ter-pull, Q4_K_M, ~2 GB).
- Flow memakai provider persis ini:
  ```yaml
  provider:
    type: io.kestra.plugin.ai.provider.Ollama
    endpoint: http://127.0.0.1:11434
    modelName: qwen2.5-coder:3b
  ```
- Kecepatan di VM ini: 1 balasan agen ≈ 2,5–7 menit (CPU shared 1,5 core;
  model sempat unload antar eksekusi → load ulang ~2 GB). Jangan panggil agen
  2x dalam satu eksekusi. Model `1.5b` TIDAK dipakai (gagal di-pull: registry timeout).

## 6. Sumber data — apa live, apa contoh

| Sumber | Status | Keterangan |
|---|---|---|
| Cuaca BMKG | **LIVE** | `GET https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=31.71.01.1001` (Kel. Gambir, Jakarta Pusat). Respons mentah tiap eksekusi disimpan ke `data/weather/bmkg-live-<tanggal>.json` (eksekusi sukses: 9.702 byte, 22 slot 3-jam). Bila API tidak terjangkau, flow memakai snapshot `data/weather/bmkg-gambir-summary-2026-12-08.json` (respons ASLI yang diambil 8 Des 06:15 WIB) dan mencatat `weather_source: snapshot-fallback` di keputusan. |
| Analitik | **Contoh realistis** | `data/analytics/<warung>.json` — 3 warung × 7 hari, dibuat 8 Des 2026 (generator seeded, konsisten: pageview = jumlah halaman, WA rate = klik/kunjungan). Bukan traffic asli — belum ada web app live yang diukur. |
| Harga bahan pokok | **Contoh berlabel** | `data/prices/bahan-pokok-2026-12-08.json`. Kemendag SP2KP tidak menyediakan endpoint JSON publik (harga di-render JavaScript) dan hargapangan.id diblokir Cloudflare dari VM — jadi file ini snapshot contoh berlabel dengan sumber tertulis di dalamnya (bukan live feed). |

## 7. Skema keputusan — untuk dashboard (Builder A)

File: `data/decisions/<tanggal>-<warung>.json`. Skema **`warungforge.decision/v1`**:

```json
{
  "schema_version": "warungforge.decision/v1",
  "warung_id": "kopi-gambir",
  "warung_name": "Warung Kopi Gambir",
  "date": "2026-12-08",
  "generated_at": "2026-12-08T00:32:43.735888Z",
  "execution_id": "3WDTmvGuvCYRyPrXzCtCmh",
  "flow": "warungforge.warung-decide",
  "model": "qwen2.5-coder:3b (Ollama lokal, http://127.0.0.1:11434, tanpa API key)",
  "weather_source": "live-bmkg",
  "action": "tambah_banner_promo_hujan",
  "action_title": "Tambahkan Banner Promo Hujan",
  "reason": "...",
  "confidence": 0.8,
  "expected_impact": "...",
  "evidence_notes": "...",
  "evidence": {
    "analytics_7d": {"visits": 1381, "unique_visitors": 1138, "pageviews_total": 3339,
      "whatsapp_clicks": 45, "whatsapp_click_rate_pct": 3.26, "orders_via_whatsapp": 26,
      "avg_bounce_rate_pct": 64.9, "avg_session_seconds": 61.3,
      "period": {"from": "2026-12-02", "to": "2026-12-08", "days": 7}},
    "prices": {"kopi_robusta_biji_rp_per_kg": 92000, "kopi_robusta_change_7d_pct": 4.2,
      "as_of": "2026-12-08", "source_note": "snapshot contoh — lihat data/prices/..."},
    "weather": {"source": "live-bmkg",
      "endpoint": "https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=31.71.01.1001"}
  },
  "status": "proposed",
  "next_step": "Orkestrator (Cline CLI) membangun aksi ini sebagai PR ke web app warung."
}
```

- `status` selalu `proposed` (agen mengusulkan; orkestrator yang mengeksekusi).
- `action` = kode `snake_case` dari daftar contoh di prompt
  (`tambah_tombol_whatsapp_menu`, `tambah_banner_promo_hujan`, `tambah_menu_es`,
  `tambah_banner_promo_panas`, `perbaiki_halaman_menu`) — agen boleh mengusulkan
  kode lain bila datanya mendukung.
- `confidence` 0.0–1.0. Bila agen gagal mengembalikan aksi valid, flow menulis
  `action: review_manual`, `confidence: 0.0` (bukan gagal eksekusi).
- Prompt lengkap tiap eksekusi disimpan di
  `data/decisions/<tanggal>-<warung>-prompt.txt` (audit trail).
- ⚠️ **Catatan untuk Builder A:** file `data/decisions/warung-kopi-senja-2026-12-07T23-33-28.json`
  (dry-run Builder A, 7 Des 23:33) memakai bentuk BERBEDA (`"schema"` bukan
  `"schema_version"`, tanpa `evidence`/`execution_id`). Dashboard harus membaca
  skema di atas; file dry-run itu bukan output flow ini — jangan dicampur.

## 8. Perangkap Kestra 2.1 yang terbukti di VM ini (biar tidak diulang)

1. **JDK 25 wajib** (bukan 21). Launcher menolak Java < 25.
2. **`-Djava.net.preferIPv4Stack=true`** — tanpa ini worker gRPC tidak bisa konek
   ke controller di `localhost:50051` (loopback IPv6 Java rusak di VM).
3. **Basic-auth wajib + password harus valid** (min 8 karakter, huruf besar +
   kecil + angka); kalau tidak valid, semua API 401 tanpa penjelasan.
4. **Task runner proses = `io.kestra.plugin.core.runner.Process`** — BUKAN
   `io.kestra.plugin.scripts.runner.process.Process` (itu Kestra 1.x; di 2.x
   tidak terdaftar; `detect` tidak mengembalikan artifact-nya).
5. **Retry = `type: exponential` + `maxAttempts`** (bukan `maxAttempt`) +
   **`maxInterval` wajib diisi** — ketiganya pernah menggagalkan import (422).
6. **Output script task dibaca lewat `outputs.<task>.vars.<key>`**, bukan
   `outputs.<task>.<key>` (yang terakhir hanya untuk output bawaan task plugin).
7. **`{{ vars.x }}` di dalam `commands:` TIDAK me-render template bersarang**
   (nilai variabel disubstitusi mentah: `{{ inputs.repo_dir }}` ikut terkirim
   literal ke shell). **Selalu oper path lewat `env:`** (di sana rendering
   bersarang jalan) lalu pakai `$VAR` di commands.
8. **`responseFormat: JSON` → output `jsonOutput` (map), tanpa `textOutput`.**
   Tanpa responseFormat, model 3B di CPU meracau sampai token habis (timeout 10 mnt).
9. **Jangan `pkill -f` pola yang ada di command sendiri** dan **jangan kill sesi
   exec yang memegang server** — `process.kill` mematikan seluruh pohon proses
   (server ikut mati). Start server pakai `setsid` (sudah di `setup-kestra.sh`).
10. **VM restart mematikan Kestra + Ollama** (dan menghapus `/tmp`). Restart:
    `ollama serve` dulu, lalu `bash kestra/setup-kestra.sh start`. Data H2 +
    plugin tetap ada (di `kestra/.kestra-home/`, persisten).
