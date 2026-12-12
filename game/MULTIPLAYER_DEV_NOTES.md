# Catatan Pengembangan Multiplayer: Migrasi Opsi A (P2P) ke Opsi B (Supabase / PartyKit)

Dokumen ini menjelaskan arsitektur jaringan **Co-op Multiplayer** pada `game/src/net.js` serta langkah migrasi dari **Opsi A (WebRTC P2P Gratis Murni Vercel)** ke **Opsi B (Supabase Realtime / Cloudflare PartyKit)** ketika jumlah pemain tumbuh besar.

---

## 1. Arsitektur Saat Ini (Opsi A — Aktif Secara Default)
- **File:** `game/src/net.js` (`PeerP2PTransport` + `CoopSession`)
- **Cara Kerja:**
  - **Cross-Device Online (Antar HP / PC lewat Internet):** Menggunakan **WebRTC DataChannel** melalui *public signaling* PeerJS (`pnol-rpg-v1-host-<KODE>`). Seluruh website tetap 100% file statis di **Vercel Free Tier** tanpa biaya server/database.
  - **Same-Device / Offline Bridge:** Juga mengaktifkan `BroadcastChannel('pnol_room_<KODE>')` secara paralel (dengan deduplikasi nomor urut paket `seq`), sehingga Anda bisa langsung mengetes multiplayer 2–4 tab browser secara lokal bahkan saat *offline*.
- **Model Sinkronisasi (*Host-Authoritative*):**
  - **Host** menjalankan simulasi fisika zombie, gerbang *Breach*, *drop* XP, AI Bos, dan lingkaran **Revive**, lalu memancarkan `world_snap` pada `~22 Hz`.
  - **Client** mengirimkan input analog/tombol (`client_input`) pada `25 Hz` dan pilihan kartu *Level-Up* (`client_upgrade`) tanpa membekukan jalannya permainan rekan satu tim.

---

## 2. Kapan Perlu Pindah ke Opsi B?
Pindah ke **Opsi B (Supabase Free Tier / PartyKit)** ketika Anda menginginkan:
1. **Daftar Room Publik (*Public Matchmaking Lobby*)** — pemain asing bisa melihat room yang sedang buka tanpa harus saling kirim kode lewat WhatsApp.
2. **Global Leaderboard Online** — menyimpan rekor *Endless Wave* tertinggi seluruh pemain.
3. **100% Tembus Firewall Korporat/Kampus** — beberapa jaringan kantor ketat memblokir UDP WebRTC P2P, sedangkan WebSocket Supabase (`wss://`) selalu lolos lewat port `443`.

---

## 3. Langkah Migrasi 5 Menit ke Opsi B (Supabase Free Tier)

Adapter `SupabaseRealtimeTransport` **sudah disiapkan langsung di dalam `game/src/net.js`** dengan kontrak fungsi yang 100% identik (`hostRoom`, `joinRoom`, `broadcastFromHost`, `sendToHost`, `disconnect`), sehingga **tidak perlu mengubah `engine.js` maupun `main.js`**.

### Langkah 1: Buat Project Supabase Gratis
1. Daftar gratis di `https://supabase.com` (Free Tier mendukung **200 koneksi Realtime bersamaan** dan **2 juta pesan Realtime/bulan** tanpa biaya).
2. Salin `Project URL` dan `anon public key` dari menu **Project Settings -> API**.

### Langkah 2: Ubah Konfigurasi di `game/src/net.js`
Buka `game/src/net.js` pada bagian paling atas, lalu ubah `NET_CONFIG`:

```javascript
export const NET_CONFIG = {
  provider: 'supabase', // Ubah dari 'p2p' menjadi 'supabase'
  supabaseUrl: 'https://PROJECT_ID_ANDA.supabase.co',
  supabaseAnonKey: 'ANON_PUBLIC_KEY_ANDA',
  maxPlayers: 4,
};
```
*(Catatan keamanan: `anon public key` Supabase memang dirancang aman untuk ditaruh di frontend Vercel selama Row Level Security / RLS diaktifkan pada tabel database).*

### Langkah 3 (Opsional): Tabel SQL untuk Public Lobby & Global Leaderboard
Jika ingin menambahkan fitur **Daftar Room Publik** dan **Top Ranking Endless**, jalankan SQL ini di *SQL Editor* Supabase:

```sql
-- 1. Tabel Global Leaderboard (Free Play Endless)
create table public.leaderboard (
  id uuid primary key default gen_random_uuid(),
  player_name text not null check (char_length(player_name) <= 14),
  hero_id text not null,
  best_wave int not null default 1,
  kills int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.leaderboard enable row level security;

create policy "Semua orang bisa melihat leaderboard"
  on public.leaderboard for select using (true);

create policy "Pemain bisa mengirim skor valid"
  on public.leaderboard for insert
  with check (best_wave >= 1 and best_wave <= 999 and kills >= 0);

-- 2. Untuk Daftar Room Publik Tanpa Database Write:
-- Gunakan fitur Supabase Presence pada channel global `supabase.channel('public_lobby')`
-- sehingga room otomatis hilang dari daftar begitu Host menutup tab browser!
```

---

## 4. Alternatif Opsi B Lainnya: Cloudflare PartyKit (Server-Authoritative)
Jika suatu saat game ini dimainkan kompetitif (anti-cheat penuh di mana server yang menghitung posisi zombie, bukan browser Host):
1. Deploy file `engine.js` ke **PartyKit / Cloudflare Workers Durable Objects** (`npx partykit deploy` — gratis `100.000 request/hari`).
2. Buat class `PartyKitTransport` di `src/net.js` yang membungkus `WebSocket('wss://projek.username.partykit.dev/party/' + roomCode)` menggunakan 5 method adapter yang sama.
