# Skill: warung-design

Panduan desain web warung/UMKM Indonesia untuk Cline. Dipakai workflow
`warung-build.md`. Prinsip: **rapi, hangat, terbaca di HP murah, tanpa
dependensi eksternal** (tanpa Google Fonts, tanpa CDN — harus jalan offline).

## Palet "Senja Warung" (bawaan)
| Peran | Warna | Kode |
|---|---|---|
| Coklat tua (hero, footer) | `#2b1a12` | latar gelap |
| Coklat sedang | `#3e2723` | kartu info |
| Amber (aksen, harga) | `#d97706` / `#b45309` | tombol, garis, harga |
| Krem (latar) | `#fbf3e4` | latar halaman |
| Krem muda | `#f3e5cd` | chip fasilitas |
| Hijau WhatsApp | `#25d366` | tombol pesan (JANGAN diganti) |
| Tinta | `#292019` | teks utama |
| Abu hangat | `#6b5d4f` | teks sekunder |

## Tipografi
- Judul: serif sistem (`Georgia, "Times New Roman", serif`) — hangat, warung.
- Isi: sans sistem (`-apple-system, "Segoe UI", Roboto, Arial`) — terbaca di HP.
- Nama warung: `clamp(38px, 8vw, 64px)`. Judul seksi: 30px. Harga: 17px, bold, amber tua.

## Struktur halaman (urutan wajib)
1. **Hero**: nama warung besar, tagline satu kalimat, 2 tombol
   (WhatsApp hijau + "Lihat Menu"), badge jam buka + status "Buka Sekarang"
   (dihitung live dari jam buka, bukan teks statis).
2. **Tentang**: 2–3 kalimat, lalu chip fasilitas (Wifi Gratis, Parkir, dll).
3. **Menu & Harga**: kolom pencarian (filter live), kategori dengan garis
   amber, kartu menu: nama kiri, harga kanan, deskripsi kecil, tag opsional
   ("Paling Laris", "Digoreng Dadakan").
4. **Info**: 3 kartu gelap — Jam Buka, Alamat, Pesan Antar (link WA).
5. **Footer**: nama warung + "Dibangun otomatis oleh WarungForge".
6. **Tombol WA mengambang** kanan-bawah (56px, bulat, hijau).

## Aturan harga & bahasa
- Harga di `warung.json` = angka murni (mis. `8000`), dirender `Rp 8.000`
  via `toLocaleString("id-ID")`. JANGAN tulis "Rp" di data.
- Harga wajar warung Indonesia: kopi 5.000–15.000, gorengan 3.000–8.000,
  makanan berat 10.000–25.000. Kalau prompt tidak menyebut harga, pakai
  rentang ini — jangan 50.000 untuk kopi tubruk.
- Semua teks UI Bahasa Indonesia. Jangan pakai lorem ipsum.
- Nomor WhatsApp: format internasional tanpa `+` dan tanpa spasi
  (`62812…`), link `https://wa.me/<nomor>?text=<pesan ter-encode>`.

## Jangan
- Jangan pakai gambar eksternal (Unsplash/dll) — situs harus utuh offline.
  Dekorasi hanya CSS (gradasi, pola titik radial).
- Jangan pakai emoji sebagai satu-satunya penanda aksi (tombol WA tetap
  bertuliskan "Pesan via WhatsApp", bukan hanya ikon).
- Jangan buat menu lebih dari 4 kategori atau 20 item tanpa diminta.
