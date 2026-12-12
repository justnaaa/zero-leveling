# PERINGKAT NOL: Eclipse Breach — Pixel Action RPG (Solo & Co-op)

Game web *16-Bit Dark Fantasy Pixel Action RPG* (Mobile & PC) yang mengadaptasi karakter dan seluruh alur cerita **Peringkat Nol: Gerbang yang Memilih Pecundang**.

## Fitur Utama
- **Story Mode 5 Season Penuh (50 Chapter Tersambung):**
  - **Season 1 (Ch. 1–10):** *Kebangkitan Gerhana* — Adaptasi penuh Episode 1–10 (Obsidian Hound, Fenrir, Vael, Penjara Bayangan, Garan, & Korgath).
  - **Season 2 (Ch. 11–20):** *Labirin Cermin & Kota Bara* — Ratu Cermin Nyxara, Gerbang Pintas Lantai 3, & Duel melawan Kael Parasit.
  - **Season 3 (Ch. 21–30):** *Makam Penguasa & Rahasia 1000 Tahun* — Rawa Bangkai, Perpustakaan Abu, Naga Tulang Ignis, & pengorbanan Garan.
  - **Season 4 (Ch. 31–40):** *Medan Perang Abadi & Gerbang Emas* — Kebangkitan *Panah Jiwa Murni* Mina & `[Kedaulatan Gerhana]`.
  - **Season 5 (Ch. 41–50):** *Takhta Tanpa Angka (Grand Finale)* — Pertarungan akhir melawan Vael & *The Architect Core*!
- **Mabar Co-op 2–4 Pemain Gratis (Opsi A — WebRTC P2P Murni Vercel):**
  - Buat Room 5 huruf atau salin **Link Invite (`?room=KODE`)** langsung ke WhatsApp teman.
  - Bisa mabar di **Story Chapter** maupun **Endless Zombie Survival** dengan karakter berbeda (**Raka, Mina, Kael, Garan**).
  - Fitur **Lingkaran Revive Rekan**, **Non-Blocking Co-op Level-Up** (pilih upgrade sambil tetap bergerak tanpa membekukan layar teman), dan **Co-op Boss Scaling**.
- **Siap Upgrade ke Opsi B (Supabase / PartyKit):**
  - Arsitektur jaringan di `src/net.js` sudah menyediakan adapter `SupabaseRealtimeTransport` dan panduan lengkap di `MULTIPLAYER_DEV_NOTES.md`.

## Menjalankan Secara Lokal
```bash
cd game
npm run dev
```
Buka `http://localhost:4173` (Anda bahkan bisa membuka 2 tab browser sekaligus untuk mengetes Mabar Co-op!).

## Deploy Gratis ke Vercel
Atur **Root Directory** ke `game` pada dashboard Vercel (atau jalankan `npx vercel` di dalam folder `game/`). Tidak memerlukan server backend tambahan.
