# PERINGKAT NOL (Zero Leveling) — Universe & 16-Bit Pixel Action RPG

Proyek cerita orisinal anime *Dark Fantasy Leveling* (**Peringkat Nol: Gerbang yang Memilih Pecundang**) beserta game web **16-Bit Pixel Action RPG (Solo & 2–4 Player WebRTC Co-op)** yang siap dimainkan di Mobile maupun PC dan di-deploy gratis ke **Vercel**.

---

## Struktur Proyek
- [`cerita/`](./cerita) — Alur lengkap 5 Arc (Episode 1–50) & naskah detail Episode 1–10.
- [`karakter/`](./karakter) — Desain visual karakter, matriks suara, dan *reference sheets* (Raka, Mina, Kael, Garan, Vael, Fenrir, Korgath, Shadow Jailer, & Sistem ECLIPSE).
- [`game/`](./game) — Game Web **PERINGKAT NOL: Eclipse Breach** (*Mobile-first 16-Bit Pixel Action RPG*).

---

## Fitur Utama Game (`game/`)
- **5 Season Story Mode (50 Chapter Tersambung)** mengikuti kisah asli Raka dari `LV. 0` hingga Takhta Gerhana.
- **4 Variasi Misi:** *Breach & Boss*, *Buru 3 Jenderal Elite*, *Jaga Inti Kristal Jiwa*, dan *Badai Horde*.
- **Sistem *"◐ Ekstrak Bayangan"*:** Cabut bayangan dari mayat *Zombie Elite* bermahkota untuk menjadikannya prajurit bayanganmu!
- **3-Hit Combo Finisher, Bar *Eclipse Overdrive*, & Evolusi Senjata Lv.3** — dengan sistem **Level-Up Non-Blocking** (tidak menghentikan permainan, mendukung tombol `1/2/3` & `AUTO: ON`).
- **Mabar Co-op 2–4 Pemain Gratis (WebRTC P2P)** lengkap dengan Kode Room 5 huruf, *Share Link Invite*, dan lingkaran **Revive Rekan**.

## Menjalankan Game Secara Lokal
```bash
cd game
npm run dev
```
Buka `http://localhost:4173`.

## Deploy ke Vercel
Repository ini sudah dilengkapi `vercel.json` dan `.vercelignore` di root—cukup hubungkan repo `zero-leveling` ke **Vercel** dan game langsung aktif!
