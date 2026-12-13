// Game Balance, Heroes, Zombies, Bosses, Leveling Math, 5-Season (50-Chapter) Connected Story & Soul Shop

export const MAX_RUN_LEVEL = 15;
export const MAX_SKILL_SLOTS = 5;
export const MAX_SKILL_STACK = 3;

export function calcXpRequired(level) {
  const safeLv = Math.max(0, Math.floor(Number(level) || 0));
  return Math.max(40, Math.floor(48 + safeLv * 32 + Math.pow(safeLv, 1.52) * 12));
}

export const HEROES = {
  raka: {
    id: 'raka',
    name: 'RAKA',
    title: 'Peringkat Nol • Wadah Kosong',
    role: 'Assassin & Summoner',
    portrait: './assets/portraits/raka.png',
    sprite: 'raka',
    attackType: 'melee_fast',
    attackIcon: '🗡️',
    skillIcon: '🔮',
    skillName: 'GERHANA',
    ultiIcon: '🐺',
    ultiName: 'FENRIR',
    baseHp: 130,
    baseAtk: 24,
    baseSpeed: 198,
    attackInterval: 0.32,
    attackRange: 84,
    dashCd: 2.6,
    skillCd: 6.0,
    ultiCd: 13.5,
    color: '#c084fc',
    desc: 'Serangan belati ungu super cepat. Ulti memanggil serigala bayangan Fenrir yang ikut memburu zombie!',
  },
  mina: {
    id: 'mina',
    name: 'MINA',
    title: 'Pemanah Jiwa',
    role: 'Ranged Piercing Archer',
    portrait: './assets/portraits/mina.png',
    sprite: 'mina',
    attackType: 'ranged_bow',
    attackIcon: '🏹',
    skillIcon: '✨',
    skillName: 'KIPAS',
    ultiIcon: '☄️',
    ultiName: 'HUJAN',
    baseHp: 112,
    baseAtk: 21,
    baseSpeed: 208,
    attackInterval: 0.36,
    attackRange: 340,
    dashCd: 2.4,
    skillCd: 5.5,
    ultiCd: 12.5,
    color: '#fde047',
    desc: 'Menembakkan panah jarak jauh menembus barisan zombie. Skill Kipas & Ulti Hujan Panah Jiwa!',
  },
  kael: {
    id: 'kael',
    name: 'KAEL',
    title: 'Kapten Pedang Bara',
    role: 'Flame Cleave Knight',
    portrait: './assets/portraits/kael.png',
    sprite: 'kael',
    attackType: 'melee_wide',
    attackIcon: '⚔️',
    skillIcon: '🔥',
    skillName: 'BARA',
    ultiIcon: '💥',
    ultiName: 'SURYA',
    baseHp: 150,
    baseAtk: 28,
    baseSpeed: 184,
    attackInterval: 0.44,
    attackRange: 98,
    dashCd: 3.0,
    skillCd: 6.5,
    ultiCd: 14.0,
    color: '#fb923c',
    desc: 'Tebasan pedang api area lebar dengan damage tinggi. Skill mengirim 3 gelombang api penembus!',
  },
  garan: {
    id: 'garan',
    name: 'GARAN',
    title: 'Veteran Singa Emas',
    role: 'Tank Lancer & Aegis',
    unlockSeason: 'S1 • Ch.8',
    portrait: './assets/portraits/garan.png',
    sprite: 'garan',
    attackType: 'melee_spear',
    attackIcon: '🔱',
    skillIcon: '🛡️',
    skillName: 'AEGIS',
    ultiIcon: '⚡',
    ultiName: 'GEMPA',
    baseHp: 180,
    baseAtk: 26,
    baseSpeed: 176,
    attackInterval: 0.42,
    attackRange: 112,
    dashCd: 3.1,
    skillCd: 7.0,
    ultiCd: 14.5,
    color: '#86efac',
    desc: 'HP tebal & jangkauan tombak panjang dengan knockback kuat. Skill Aegis memulihkan HP tim!',
  },
  nyxara: {
    id: 'nyxara',
    name: 'NYXARA',
    title: 'Putri Labirin Cermin',
    role: 'Mirror Laser Mage (S2)',
    unlockSeason: 'S2 • Ch.13',
    portrait: './assets/portraits/nyxara.png',
    sprite: 'nyxara',
    attackType: 'ranged_bow',
    attackIcon: '🪞',
    skillIcon: '💎',
    skillName: 'PRISMA',
    ultiIcon: '❄️',
    ultiName: 'KRISTAL',
    baseHp: 124,
    baseAtk: 25,
    baseSpeed: 210,
    attackInterval: 0.33,
    attackRange: 360,
    dashCd: 2.3,
    skillCd: 5.5,
    ultiCd: 12.0,
    color: '#38bdf8',
    desc: 'Penyihir Cermin Season 2! Menembakkan laser kristal cepat, Skill Prisma & Ulti Ledakan 16 Kristal Es!',
  },
  damian: {
    id: 'damian',
    name: 'DAMIAN',
    title: 'Ketua Asosiasi Rank-S',
    role: 'Thunder Paladin (S3)',
    unlockSeason: 'S3 • Ch.24',
    portrait: './assets/portraits/damian.png',
    sprite: 'damian',
    attackType: 'melee_wide',
    attackIcon: '🔨',
    skillIcon: '⚡',
    skillName: 'PETIR',
    ultiIcon: '🌩️',
    ultiName: 'BADAI',
    baseHp: 172,
    baseAtk: 30,
    baseSpeed: 188,
    attackInterval: 0.40,
    attackRange: 104,
    dashCd: 2.8,
    skillCd: 6.0,
    ultiCd: 13.5,
    color: '#facc15',
    desc: 'Paladin Rank-S Season 3! Hantaman Palu Petir menyambar musuh berantai & Ulti memanggil Badai Kilat!',
  },
  ignis: {
    id: 'ignis',
    name: 'IGNIS',
    title: 'Jenderal Naga Tulang',
    role: 'Necro-Dragon Knight (S3)',
    unlockSeason: 'S3 • Ch.29',
    portrait: './assets/portraits/ignis.png',
    sprite: 'ignis',
    attackType: 'ranged_bow',
    attackIcon: '🐉',
    skillIcon: '🟢',
    skillName: 'NAPAS',
    ultiIcon: '☄️',
    ultiName: 'METEOR',
    baseHp: 168,
    baseAtk: 29,
    baseSpeed: 192,
    attackInterval: 0.38,
    attackRange: 310,
    dashCd: 2.7,
    skillCd: 5.8,
    ultiCd: 13.5,
    color: '#4ade80',
    desc: 'Jenderal Naga Season 3! Menyemburkan bola api zamrud penembus & Ulti menjatuhkan Meteor Naga!',
  },
  vael: {
    id: 'vael',
    name: 'VAEL',
    title: 'Wadah Kosong Pertama',
    role: 'Celestial Time Arbiter (S5)',
    unlockSeason: 'S5 • Ch.45',
    portrait: './assets/portraits/vael.png',
    sprite: 'vael',
    attackType: 'ranged_bow',
    attackIcon: '✨',
    skillIcon: '☀️',
    skillName: 'CAHAYA',
    ultiIcon: '⏳',
    ultiName: 'BEKU WAKTU',
    baseHp: 158,
    baseAtk: 33,
    baseSpeed: 214,
    attackInterval: 0.31,
    attackRange: 380,
    dashCd: 2.2,
    skillCd: 5.5,
    ultiCd: 14.0,
    color: '#fde047',
    desc: 'Karakter Legendaris Season 5! Menembakkan tombak cahaya emas & Ulti MEMBEKUKAN WAKTU semua musuh!',
  },
};

export const ZOMBIE_TYPES = {
  walker: {
    id: 'walker',
    name: 'Zombie Dungeon',
    sprite: 'walker',
    hp: 54,
    atk: 14,
    speed: 90,
    radius: 17,
    scale: 2.8,
    xp: 14,
    shards: 1,
  },
  runner: {
    id: 'runner',
    name: 'Ghoul Pelari',
    sprite: 'runner',
    hp: 40,
    atk: 16,
    speed: 144,
    radius: 15,
    scale: 2.6,
    xp: 17,
    shards: 1,
  },
  brute: {
    id: 'brute',
    name: 'Zombie Zirah Besi',
    sprite: 'brute',
    hp: 148,
    atk: 24,
    speed: 64,
    radius: 23,
    scale: 3.4,
    xp: 34,
    shards: 3,
    knockResist: 0.65,
  },
  spitter: {
    id: 'spitter',
    name: 'Zombie Penyembur Racun',
    sprite: 'spitter',
    hp: 66,
    atk: 18,
    speed: 76,
    radius: 17,
    scale: 2.8,
    xp: 24,
    shards: 2,
    ranged: true,
  },
  exploder: {
    id: 'exploder',
    name: 'Mayat Bara Meledak',
    sprite: 'exploder',
    hp: 50,
    atk: 32,
    speed: 118,
    radius: 16,
    scale: 2.8,
    xp: 22,
    shards: 2,
    explodes: true,
  },
};

export const BOSSES = {
  boss_hound: {
    id: 'boss_hound',
    name: 'OBSIDIAN HOUND',
    portrait: './assets/portraits/fenrir.png',
    sprite: 'boss_hound',
    hp: 650,
    atk: 20,
    speed: 106,
    radius: 32,
    scale: 4.4,
    xp: 180,
    shards: 16,
    pattern: 'hound',
  },
  boss_jailer: {
    id: 'boss_jailer',
    name: 'SIPIR PENJARA BAYANGAN',
    portrait: './assets/portraits/jailer.png',
    sprite: 'boss_jailer',
    hp: 880,
    atk: 23,
    speed: 98,
    radius: 30,
    scale: 4.3,
    xp: 230,
    shards: 20,
    pattern: 'jailer',
  },
  boss_korgath: {
    id: 'boss_korgath',
    name: 'KORGATH • ALGOJO RANTAI BESI',
    portrait: './assets/portraits/korgath.png',
    sprite: 'boss_korgath',
    hp: 1260,
    atk: 28,
    speed: 86,
    radius: 36,
    scale: 4.8,
    xp: 310,
    shards: 28,
    pattern: 'korgath',
  },
  boss_nyxara: {
    id: 'boss_nyxara',
    name: 'NYXARA • RATU CERMIN',
    portrait: './assets/portraits/nyxara.png',
    sprite: 'boss_nyxara',
    hp: 1680,
    atk: 32,
    speed: 112,
    radius: 30,
    scale: 4.3,
    xp: 350,
    shards: 34,
    pattern: 'jailer',
  },
  boss_kael: {
    id: 'boss_kael',
    name: 'KAEL • PARASIT GERHANA',
    portrait: './assets/portraits/kael_dark.png',
    sprite: 'boss_kael',
    hp: 1750,
    atk: 32,
    speed: 124,
    radius: 29,
    scale: 4.2,
    xp: 420,
    shards: 42,
    pattern: 'kael',
  },
  boss_ignis: {
    id: 'boss_ignis',
    name: 'IGNIS • JENDERAL NAGA TULANG',
    portrait: './assets/portraits/fenrir.png',
    sprite: 'boss_ignis',
    hp: 2150,
    atk: 35,
    speed: 116,
    radius: 35,
    scale: 4.8,
    xp: 500,
    shards: 52,
    pattern: 'korgath',
  },
  boss_vael: {
    id: 'boss_vael',
    name: 'VAEL • SANG PENGAWAS',
    portrait: './assets/portraits/vael.png',
    sprite: 'boss_vael',
    hp: 2550,
    atk: 37,
    speed: 108,
    radius: 31,
    scale: 4.4,
    xp: 620,
    shards: 68,
    pattern: 'vael',
  },
  boss_architect: {
    id: 'boss_architect',
    name: 'ARCHITECT CORE • INTI SISTEM',
    portrait: './assets/portraits/sistem.png',
    sprite: 'boss_architect',
    hp: 3100,
    atk: 40,
    speed: 112,
    radius: 36,
    scale: 4.9,
    xp: 900,
    shards: 110,
    pattern: 'vael',
  },
};

export const UPGRADES = [
  {
    id: 'atk_up',
    icon: '🗡️',
    title: 'Taring Naga',
    shortLabel: 'ATK +22%',
    evolveTitle: '🌟 PETIR GERHANA',
    desc: 'ATK +22%. (Lv.3: Serangan memicu Petir Berantai ke 3 zombie!)',
    apply: (p) => { p.atkMult += 0.22; },
  },
  {
    id: 'aspd_up',
    icon: '⚡',
    title: 'Insting Kilat',
    shortLabel: 'ASPD +20%',
    evolveTitle: '🌟 BAYANGAN GANDA',
    desc: 'ASPD +20% & CD -10%. (Lv.3: Tembakan bayangan ganda otomatis!)',
    apply: (p) => {
      p.atkSpeedMult += 0.2;
      p.cdr = Math.min(0.55, p.cdr + 0.1);
    },
  },
  {
    id: 'hp_up',
    icon: '❤️',
    title: 'Wadah Abadi',
    shortLabel: 'HP +45',
    evolveTitle: '🌟 JANTUNG ABADI',
    desc: 'Max HP +45 & Heal +55. (Lv.3: Regen deras +5 HP/detik!)',
    apply: (p) => {
      p.maxHp += 45;
      p.hp = Math.min(p.maxHp, p.hp + 55);
      if ((p.upgradeStacks?.hp_up || 0) >= 3) p.hpRegen += 4.5;
    },
  },
  {
    id: 'orb_blade',
    icon: '🔮',
    title: 'Bilah Orbit',
    shortLabel: 'Orbit +1',
    evolveTitle: '🌟 SABIT BADAI',
    desc: '+1 Bilah Orbit. (Lv.3: Berevolusi jadi Sabit Badai Emas cepat!)',
    apply: (p) => { p.orbitBlades = Math.min(6, p.orbitBlades + 1); },
  },
  {
    id: 'summon_wolf',
    icon: '🐺',
    title: 'Kontrak Fenrir',
    shortLabel: 'Fenrir +1',
    evolveTitle: '🌟 ALPHA FENRIR',
    desc: 'Serigala Pendamping +15% Dmg (menyerang saat kamu bertarung, maks 2). Lv.3: Evolusi Alpha Fenrir!',
    apply: (p, game) => {
      p.summonDmgMult += 0.15;
      const isAlpha = (p.upgradeStacks?.summon_wolf || 0) >= 3;
      game.spawnPermanentWolf(p, isAlpha);
    },
  },
  {
    id: 'vamp',
    icon: '🩸',
    title: 'Lahap Jiwa',
    shortLabel: 'Lifesteal +3',
    evolveTitle: '🌟 RAJA VAMPIR',
    desc: 'Pulih +3 HP tiap kill. (Lv.3: Ledakan darah area tiap 8 kill!)',
    apply: (p) => { p.lifeOnKill += 3; },
  },
  {
    id: 'crit',
    icon: '🎯',
    title: 'Mata Gerhana',
    shortLabel: 'Crit +18%',
    evolveTitle: '🌟 MATA DEWA',
    desc: 'Crit +18% & Crit Dmg +40%.',
    apply: (p) => {
      p.critChance = Math.min(0.9, p.critChance + 0.18);
      p.critMult += 0.4;
    },
  },
  {
    id: 'speed',
    icon: '💨',
    title: 'Langkah Kilat',
    shortLabel: 'Speed +16%',
    evolveTitle: '🌟 JEJAK KILAT',
    desc: 'Gerak +16% & CD Dash -20%. (Lv.3: Dash meninggalkan ledakan!)',
    apply: (p) => {
      p.speedMult = Math.min(1.85, p.speedMult + 0.16);
      p.dashCdr = Math.min(0.6, p.dashCdr + 0.2);
    },
  },
  {
    id: 'armor',
    icon: '🛡️',
    title: 'Zirah Obsidian',
    shortLabel: 'Armor +18%',
    evolveTitle: '🌟 PERISAI DURI',
    desc: 'Kurangi dmg -18% & Regen +1.5. (Lv.3: Pantulkan dmg ke penabrak!)',
    apply: (p) => {
      p.dmgReduction = Math.min(0.65, p.dmgReduction + 0.18);
      p.hpRegen += 1.5;
    },
  },
  {
    id: 'magnet',
    icon: '🧲',
    title: 'Magnet Jiwa',
    shortLabel: 'XP +25%',
    evolveTitle: '🌟 PUSARAN JIWA',
    desc: 'Radius serap +75 & Bonus XP +25%!',
    apply: (p) => {
      p.pickupRadius += 75;
      p.xpMult += 0.25;
    },
  },
];

export const RELICS = [
  {
    id: 'fang_obsidian',
    icon: '🐺',
    name: 'Taring Obsidian',
    dropChapter: 1, // Ch. 2 (index 1)
    source: 'Drop Bos Ch.2 (Obsidian Hound)',
    desc: 'Crit Chance +15% & otomatis mulai bersama 1 Serigala Bayangan Fenrir!',
    applyStart: (p, game) => {
      p.critChance = Math.min(0.9, p.critChance + 0.15);
      game.spawnPermanentWolf(p, false);
    },
  },
  {
    id: 'heart_korgath',
    icon: '⛓️',
    name: 'Jantung Besi Korgath',
    dropChapter: 9, // Ch. 10 (Finale S1)
    source: 'Drop Finale Season 1 (Korgath)',
    desc: 'Max HP +65 & kurangi semua damage musuh sebesar -12%.',
    applyStart: (p) => {
      p.maxHp += 65;
      p.hp += 65;
      p.dmgReduction = Math.min(0.68, p.dmgReduction + 0.12);
    },
  },
  {
    id: 'prism_nyxara',
    icon: '🪞',
    name: 'Prisma Ratu Cermin',
    dropChapter: 12, // Ch. 13
    source: 'Drop Bos Ch.13 (Nyxara)',
    desc: 'Setiap serangan ke-3 (Finisher) menembakkan 2 laser kristal tambahan!',
    applyStart: (p) => { p.hasPrismRelic = true; },
  },
  {
    id: 'ember_kael',
    icon: '🔥',
    name: 'Inti Bara Kael',
    dropChapter: 19, // Ch. 20 (Finale S2)
    source: 'Drop Finale Season 2 (Kael)',
    desc: 'Semua Damage meningkat +25% & Lifesteal +2 HP tiap kill.',
    applyStart: (p) => {
      p.atkMult += 0.25;
      p.lifeOnKill += 2;
    },
  },
  {
    id: 'thunder_seal',
    icon: '⚡',
    name: 'Lencana Petir Rank-S',
    dropChapter: 23, // Ch. 24
    source: 'Drop Bos Ch.24 (Perpustakaan Abu)',
    desc: 'Kecepatan Serang +22% & serangan memicu sambaran petir!',
    applyStart: (p) => {
      p.atkSpeedMult += 0.22;
      p.upgradeStacks.atk_up = Math.max(p.upgradeStacks.atk_up || 0, 3);
    },
  },
  {
    id: 'crown_ignis',
    icon: '🐉',
    name: 'Mahkota Naga Ignis',
    dropChapter: 29, // Ch. 30 (Finale S3)
    source: 'Drop Finale Season 3 (Ch.30)',
    desc: 'Mulai setiap stage langsung dengan +2 Bilah Orbit Gerhana!',
    applyStart: (p) => { p.orbitBlades = Math.min(6, p.orbitBlades + 2); },
  },
  {
    id: 'soul_arrow',
    icon: '🏹',
    name: 'Panah Jiwa Murni',
    dropChapter: 39, // Ch. 40 (Finale S4)
    source: 'Drop Finale Season 4 (Ch.40)',
    desc: 'Kecepatan Gerak +16%, Radius Magnet XP +90, & Bonus XP +25%!',
    applyStart: (p) => {
      p.speedMult += 0.16;
      p.pickupRadius += 90;
      p.xpMult += 0.25;
    },
  },
  {
    id: 'mask_vael',
    icon: '⏳',
    name: 'Topeng Retak Vael',
    dropChapter: 44, // Ch. 45
    source: 'Drop Bos Ch.45 (Vael)',
    desc: 'Cooldown semua Skill, Ulti, & Dash lebih cepat 25%!',
    applyStart: (p) => {
      p.cdr = Math.min(0.6, p.cdr + 0.25);
      p.dashCdr = Math.min(0.65, p.dashCdr + 0.25);
    },
  },
  {
    id: 'core_architect',
    icon: '◐',
    name: 'Cincin Kosmik Architect',
    dropChapter: 49, // Ch. 50 (Tamat)
    source: 'Drop Grand Finale Ch.50 (Architect Core)',
    desc: ' Pusaka Tertinggi: ATK +35%, Max HP +80, & Overdrive 2x lebih cepat!',
    applyStart: (p) => {
      p.atkMult += 0.35;
      p.maxHp += 80;
      p.hp += 80;
      p.feverGainMult = 2.0;
    },
  },
];

export const SHOP_ITEMS = [
  {
    id: 'hp',
    name: 'Vitalitas Wadah',
    desc: '+24 Max HP awal di setiap chapter.',
    baseCost: 15,
    costStep: 12,
    maxLv: 12,
  },
  {
    id: 'atk',
    name: 'Tempaan Taring Naga',
    desc: '+12% Damage serangan awal.',
    baseCost: 18,
    costStep: 15,
    maxLv: 12,
  },
  {
    id: 'spd',
    name: 'Sepatu Pemburu',
    desc: '+6% Kecepatan gerak awal.',
    baseCost: 14,
    costStep: 12,
    maxLv: 8,
  },
  {
    id: 'xp',
    name: 'Segel Sinkronisasi',
    desc: '+14% Bonus XP dari semua zombie.',
    baseCost: 16,
    costStep: 14,
    maxLv: 10,
  },
];

export const SEASONS = [
  {
    id: 1,
    label: 'SEASON 1',
    title: 'Kebangkitan Gerhana',
    episodes: 'Chapter 1–10',
    summary: 'Pengkhianatan Kael di ruang bos, kebangkitan Sistem ECLIPSE & Fenrir, ultimatum 7 hari Vael, hingga penaklukan Lantai 1 Penjara Bayangan.',
    theme: { floorA: '#171326', floorB: '#1e1933', wall: '#4c1d95', accent: '#c084fc' },
  },
  {
    id: 2,
    label: 'SEASON 2',
    title: 'Labirin Cermin & Kota Bara',
    episodes: 'Chapter 11–20',
    summary: 'Ujian bayangan cermin di Lantai 2, Penjaga Kembar Lantai 3, pembukaan Gerbang Pintas, dan duel balas dendam melawan Kael Parasit di kota!',
    theme: { floorA: '#0f1b2d', floorB: '#16263d', wall: '#0284c7', accent: '#38bdf8' },
  },
  {
    id: 3,
    label: 'SEASON 3',
    title: 'Makam Penguasa & Rahasia 1000 Tahun',
    episodes: 'Chapter 21–30',
    summary: 'Menembus Rawa Bangkai & Perpustakaan Abu Lantai 4–6, membongkar konspirasi panen jiwa, menaklukkan Naga Tulang Ignis, dan pengorbanan Garan.',
    theme: { floorA: '#11221c', floorB: '#172e26', wall: '#15803d', accent: '#4ade80' },
  },
  {
    id: 4,
    label: 'SEASON 4',
    title: 'Medan Perang Abadi & Gerbang Emas',
    episodes: 'Chapter 31–40',
    summary: 'Amukan dingin Raka di Lantai 7–9, kebangkitan Panah Jiwa Murni milik Mina, dan perang dua dunia menahan invasi Gerbang Takhta Emas.',
    theme: { floorA: '#241214', floorB: '#30181b', wall: '#991b1b', accent: '#f97316' },
  },
  {
    id: 5,
    label: 'SEASON 5',
    title: 'Takhta Tanpa Angka (Finale)',
    episodes: 'Chapter 41–50',
    summary: 'Puncak Lantai 10: terungkapnya masa lalu Vael sebagai Wadah Kosong pertama, penghancuran Architect Core, dan kebebasan umat manusia!',
    theme: { floorA: '#1a162e', floorB: '#241e3d', wall: '#ca8a04', accent: '#fde047' },
  },
];

const CHAPTER_SPECS = [
  // ================= SEASON 1 (Chapters 1-10: Exact Episode 1-10 Adaptation) =================
  {
    s: 1, c: 1, name: 'Manusia Tanpa Angka', bossId: 'boss_hound', portrait: './assets/portraits/raka.png',
    mix: [['walker'], ['walker', 'runner']],
    pre: [
      { speaker: 'KAEL', portrait: './assets/portraits/kael.png', text: 'Cepat sedikit, Nol! Orang level nol memang cuma berguna jadi tameng penahan pintu ruang bos!' },
      { speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Raka!! Jangan tinggalkan dia sendirian di sarang monster itu!' },
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Segel ke-nol terbuka. Sistem Terlarang aktif. Pilih: mati sebagai mangsa, atau telan bayangan pembunuhmu?' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Aku belum mau mati seperti sampah... Aktifkan!' },
    ],
    post: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Kontrak diterima. Langkah Bayangan terbuka—bersiaplah menghadapi sang pemangsa utama ruang ini!' },
    ],
  },
  {
    s: 1, c: 2, name: 'Kontrak Darah Pertama', bossId: 'boss_hound', portrait: './assets/portraits/fenrir.png',
    mix: [['walker', 'runner'], ['runner', 'walker']],
    pre: [
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Satu kesempatan cukup! Garis retak ungu di leher Obsidian Hound itu adalah titik lemahnya!' },
    ],
    post: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'LEVEL UP: [PEMAKAN BOS]! Bayangan pertama telah tunduk.' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Bangkit... Fenrir! Sekarang saatnya mendobrak pintu batu keluar!' },
    ],
  },
  {
    s: 1, c: 3, name: 'Hutang Nyawa Gerbang Keluar', bossId: 'boss_jailer', portrait: './assets/portraits/kael.png',
    mix: [['walker', 'runner'], ['walker', 'runner', 'brute']],
    pre: [
      { speaker: 'KAEL', portrait: './assets/portraits/kael.png', text: 'T-tidak mungkin! Alat pengukur Levelku pecah?! Kau pasti mencuri artefak terlarang!' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Hutang nyawa tidak kubayar dengan pembunuhan, Kael. Tapi namamu kucatat sebagai pengecut pertama.' },
    ],
    post: [
      { speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Raka, lihat ke langit kota! Gerbang emas raksasa... Itu Gerbang Peringkat S?!' },
    ],
  },
  {
    s: 1, c: 4, name: 'Pemburu yang Diburu', bossId: 'boss_jailer', portrait: './assets/portraits/vael.png',
    mix: [['runner', 'spitter'], ['walker', 'runner', 'spitter']],
    unlockHero: 'mina',
    pre: [
      { speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Angka nol di tanganmu adalah Wadah Kosong. Kau punya 7 hari menaklukkan Menara Gerhana sebelum dunia ini kuhapus.' },
      { speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Kali ini aku tidak akan lari meninggalkanmu, Raka! (Karakter MINA terbuka!)' },
    ],
    post: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Memasuki Lantai 1: Penjara Bayangan. Hitung mundur 167:59:59 dimulai.' },
    ],
  },
  {
    s: 1, c: 5, name: 'Aturan Penjara Bayangan', bossId: 'boss_jailer', portrait: './assets/portraits/jailer.png',
    mix: [['walker', 'spitter'], ['runner', 'spitter', 'brute']],
    pre: [
      { speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Sihir Level dunia luar dinonaktifkan di lantai ini?!' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Aturan mereka tidak berlaku pada Wadah Kosong. Mundur ke belakangku, Mina—Sipir Bayangan datang!' },
    ],
    post: [
      { speaker: 'GARAN (SUARA SEL)', portrait: './assets/portraits/garan.png', text: 'Hei, anak muda! Jangan sentuh darah di lantai itu... Penjaga aslinya mendeteksi detak jantungmu!' },
    ],
  },
  {
    s: 1, c: 6, name: 'Tawanan dari Masa Lalu', bossId: 'boss_jailer', portrait: './assets/portraits/garan.png',
    mix: [['runner', 'spitter'], ['brute', 'spitter', 'exploder']],
    pre: [
      { speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Sepuluh tahun aku ditawan di sini. Semua pemburu yang kalah dijadikan zombie baterai Menara ini!' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Mata Gerhana aktif! Kabut ilusi ini tidak mempan padaku—ayo kita bebaskan Garan!' },
    ],
    post: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'PERINGATAN PELANGGARAN: Tawanan dibebaskan! Bos Lantai 1 bangun: [Korgath, Algojo Rantai Besi]!' },
    ],
  },
  {
    s: 1, c: 7, name: 'Algojo Rantai Besi', bossId: 'boss_korgath', portrait: './assets/portraits/korgath.png',
    mix: [['brute', 'walker'], ['brute', 'runner', 'exploder']],
    pre: [
      { speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Zirah depannya kebal bayangan! Semua rantai itu terhubung ke jantung besi di punggungnya!' },
      { speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Biarkan aku mengalihkan pandangannya dengan panah kawat baja! Raka, incar punggungnya!' },
    ],
    post: [
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Sial, sayap rantainya mencengkeram tanganku! Kalau satu bayangan tidak cukup... ambil semuanya!' },
    ],
  },
  {
    s: 1, c: 8, name: 'Tiga Bayangan', bossId: 'boss_korgath', portrait: './assets/portraits/korgath.png',
    mix: [['brute', 'spitter'], ['brute', 'exploder', 'runner']],
    unlockHero: 'garan',
    pre: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Sinkronisasi 25%! Skill terbuka: [Ekstraksi Massal]. Bangkitkan Sipir Bayangan dan hancurkan inti Korgath!' },
    ],
    post: [
      { speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Korgath benar-benar tumbang! Mulai sekarang tombakku siap bertarung di sisimu, Nak! (Karakter GARAN terbuka!)' },
    ],
  },
  {
    s: 1, c: 9, name: 'Harga Ambisi Kael', bossId: 'boss_jailer', portrait: './assets/portraits/kael_dark.png',
    mix: [['runner', 'exploder'], ['brute', 'exploder', 'spitter']],
    pre: [
      { speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Pakai pusaka [Belati Taring Naga] ini, Raka. Senjata ini memilihmu.' },
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Peringatan Anomali: Terdeteksi Parasit Sistem membakar Distrik Guild Perak di dunia luar!' },
    ],
    post: [
      { speaker: 'KAEL (PROYEKSI)', portrait: './assets/portraits/kael_dark.png', text: 'Kau dengar aku, Raka? Cepatlah keluar sebelum seluruh kota ini kubakar jadi abu!' },
    ],
  },
  {
    s: 1, c: 10, name: 'Dua Sisi Gerhana (Finale S1)', bossId: 'boss_korgath', portrait: './assets/portraits/sistem.png',
    mix: [['brute', 'runner', 'spitter'], ['brute', 'exploder', 'spitter', 'runner']],
    pre: [
      { speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Jangan mundur lewat pintu masuk atau progresmu ter-reset! Tembus penjaga tangga ini—di Lantai 3 ada Gerbang Pintas langsung ke kota!' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Tunggu aku, Kael. Jangan mati sebelum aku datang!' },
    ],
    post: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'SEASON 1 SELESAI! Tangga terbuka menuju Lantai 2: LABIRIN CERMIN (Season 2 Terbuka!).' },
    ],
  },

  // ================= SEASON 2 (Chapters 11-20: Labirin Cermin & Duel Kota) =================
  {
    s: 2, c: 1, name: 'Langkah di Labirin Cermin', bossId: 'boss_nyxara', portrait: './assets/portraits/sistem.png',
    mix: [['runner', 'spitter'], ['runner', 'spitter', 'walker']],
    pre: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Lantai 2: Labirin Cermin. Hati-hati—setiap pantulan kaca melahirkan mayat bayangan ketakutanmu.' }],
    post: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Pantulan di cermin itu mencoba meniru gerakan kita. Tetap rapat!' }],
  },
  {
    s: 2, c: 2, name: 'Pantulan Masa Lalu', bossId: 'boss_nyxara', portrait: './assets/portraits/mina.png',
    mix: [['runner', 'exploder'], ['spitter', 'brute', 'runner']],
    pre: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Ilusi itu bilang aku cuma beban tanpa sihir Level... Akan kubuktikan dengan panahku sendiri!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Bidikan yang bagus, Mina. Cermin bagian barat mulai retak!' }],
  },
  {
    s: 2, c: 3, name: 'Takhta Ratu Cermin', bossId: 'boss_nyxara', portrait: './assets/portraits/nyxara.png',
    unlockHero: 'nyxara',
    mix: [['spitter', 'brute'], ['spitter', 'exploder', 'runner']],
    pre: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Itu pusat ilusinya—Nyxara, Ratu Cermin! Fenrir, menyatulah dengan belatiku: [Sinkronisasi Bayangan]!' }],
    post: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/nyxara.png', text: 'Nyxara ditaklukkan dan bersumpah membantu Wadah Kosong! (Karakter Baru Season 2: NYXARA Terbuka!)' }],
  },
  {
    s: 2, c: 4, name: 'Lorong Ksatria Kembar', bossId: 'boss_jailer', portrait: './assets/portraits/garan.png',
    mix: [['brute', 'runner'], ['brute', 'spitter', 'runner']],
    pre: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Kita tiba di Lantai 3. Gerbang Pintas ke kota dijaga oleh pasukan zirah kuno!' }],
    post: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Sedikit lagi! Aula Gerbang Kembar sudah terlihat di ujung jembatan.' }],
  },
  {
    s: 2, c: 5, name: 'Ujian Sol & Luna', bossId: 'boss_korgath', portrait: './assets/portraits/korgath.png',
    mix: [['brute', 'exploder'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Penjaga Gerbang Pintas hanya membuka segel jika kita menumbangkan komandan besinya dengan cepat!' }],
    post: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Segel pertama hancur! Satu penjaga terakhir lagi untuk membuka portal ke kota!' }],
  },
  {
    s: 2, c: 6, name: 'Gerbang Pintas Terbuka', bossId: 'boss_nyxara', portrait: './assets/portraits/sistem.png',
    mix: [['runner', 'spitter', 'exploder'], ['brute', 'spitter', 'runner']],
    pre: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Koordinat Portal terkunci: Alun-Alun Distrik Guild Perak. Tembus gelombang terakhir!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Portal terbuka! Bertahanlah warga kota, kami datang sekarang!' }],
  },
  {
    s: 2, c: 7, name: 'Langit Kota yang Terbakar', bossId: 'boss_kael', portrait: './assets/portraits/kael_dark.png',
    mix: [['exploder', 'runner'], ['exploder', 'brute', 'runner']],
    pre: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Ya Tuhan... seluruh jalanan kota dipenuhi api hitam dan zombie bara ciptaan Kael!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Warga sipil sudah dievakuasi ke belakang. Tinggal sumber api hitamnya di alun-alun utama.' }],
  },
  {
    s: 2, c: 8, name: 'Runtuhnya Guild Perak', bossId: 'boss_kael', portrait: './assets/portraits/kael_dark.png',
    mix: [['brute', 'exploder'], ['brute', 'exploder', 'spitter']],
    pre: [{ speaker: 'KAEL', portrait: './assets/portraits/kael_dark.png', text: 'Lihat aku sekarang, Raka! Tidak ada lagi angka Level yang membatasiku!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Itu bukan kekuatanmu, Kael. Kau hanya sedang dimakan hidup-hidup oleh parasit Vael!' }],
  },
  {
    s: 2, c: 9, name: 'Bara Pengkhianat', bossId: 'boss_kael', portrait: './assets/portraits/kael_dark.png',
    mix: [['runner', 'exploder', 'spitter'], ['brute', 'exploder', 'runner']],
    pre: [{ speaker: 'KAEL', portrait: './assets/portraits/kael_dark.png', text: 'Diam!! Kalau aku harus hancur, kubawa kau dan kota ini bersamaku!' }],
    post: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Awas Raka! Segel merah di dada Kael meledak menjadi amukan terakhir!' }],
  },
  {
    s: 2, c: 10, name: 'Akhir Ambisi Kael (Finale S2)', bossId: 'boss_kael', portrait: './assets/portraits/vael.png',
    mix: [['brute', 'exploder', 'spitter'], ['brute', 'exploder', 'spitter', 'runner']],
    unlockHero: 'kael',
    pre: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Berakhir di sini, Kael. Akan kupotong inti parasit di pedangmu!' }],
    post: [
      { speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Boneka itu sudah tidak berguna. Kupercepat batas waktumu menjadi 48 jam—naiklah ke Lantai 4!' },
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'SEASON 2 SELESAI! Memori Pedang Bara berhasil dimurnikan (Karakter KAEL & Season 3 Terbuka!).' },
    ],
  },

  // ================= SEASON 3 (Chapters 21-30: Makam Penguasa & Rahasia 1000 Tahun) =================
  {
    s: 3, c: 1, name: 'Rawa Bangkai Lantai 4', bossId: 'boss_ignis', portrait: './assets/portraits/fenrir.png',
    mix: [['spitter', 'walker'], ['spitter', 'brute', 'runner']],
    pre: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Lantai 4: Rawa Bangkai. Di sinilah ekspedisiku sepuluh tahun lalu hancur oleh racun dan naga tulang.' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Kabut racunnya menebal, tapi pasukan bayanganku bisa membuka jalur aman di depan.' }],
  },
  {
    s: 3, c: 2, name: 'Jejak Ekspedisi Singa Emas', bossId: 'boss_jailer', portrait: './assets/portraits/garan.png',
    mix: [['brute', 'spitter'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Perisai berkarat di tanah ini... milik rekan-rekan lamaku. Biarkan jiwa mereka tenang!' }],
    post: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Terima kasih, Raka. Sekarang mereka tidak lagi diperbudak Menara.' }],
  },
  {
    s: 3, c: 3, name: 'Penjaga Rawa Racun', bossId: 'boss_ignis', portrait: './assets/portraits/jailer.png',
    mix: [['spitter', 'exploder'], ['spitter', 'brute', 'exploder']],
    pre: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Di balik kabut hijau itu ada binatang tulang raksasa yang menghalangi gerbang Lantai 5!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Itu baru bayangan luarnya. Wujud asli sang jenderal naga menunggu di Lantai 6.' }],
  },
  {
    s: 3, c: 4, name: 'Perpustakaan Abu Lt. 5', bossId: 'boss_nyxara', portrait: './assets/portraits/damian.png',
    unlockHero: 'damian',
    mix: [['runner', 'spitter'], ['brute', 'spitter', 'runner']],
    pre: [{ speaker: 'DAMIAN (KETUA RANK-S)', portrait: './assets/portraits/damian.png', text: 'Aku Damian, Ketua Asosiasi Pemburu. Melihat tekadmu menyelamatkan kota, Palu Petirku kini bertarung bersamamu!' }],
    post: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Ketua Damian bergabung! (Karakter Baru Season 3: DAMIAN Terbuka!)' }],
  },
  {
    s: 3, c: 5, name: 'Prasasti Wadah Pertama', bossId: 'boss_nyxara', portrait: './assets/portraits/sistem.png',
    mix: [['spitter', 'brute'], ['spitter', 'brute', 'exploder']],
    pre: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Astaga... prasasti ini menulis bahwa sistem Level manusia bukanlah berkah, melainkan penanda ternak!' }],
    post: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Memori terkunci terbuka: Setiap 1.000 tahun, para Arbiter memanen energi jiwa manusia berlevel tinggi.' }],
  },
  {
    s: 3, c: 6, name: 'Kebenaran Sistem Panen', bossId: 'boss_jailer', portrait: './assets/portraits/raka.png',
    mix: [['runner', 'exploder', 'spitter'], ['brute', 'spitter', 'exploder']],
    pre: [
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Jadi angka nol bukan cacat... melainkan jiwa yang menolak ditandai untuk dipanen?!' },
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Benar. Dan aku adalah sisa tekad Wadah Kosong terdahulu yang memberontak.' },
    ],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Kalau begitu kita hancurkan siklus panen ini sampai ke akarnya!' }],
  },
  {
    s: 3, c: 7, name: 'Makam Naga Tulang Lt. 6', bossId: 'boss_ignis', portrait: './assets/portraits/fenrir.png',
    mix: [['brute', 'runner'], ['brute', 'exploder', 'spitter']],
    pre: [{ speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Lantai 6 bergetar hebat... Jenderal Naga Tulang Ignis sedang membangkitkan legiun tengkoraknya!' }],
    post: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Barisan depannya hancur! Bersiaplah, Ignis turun dari langit-langit makam!' }],
  },
  {
    s: 3, c: 8, name: 'Auman Jenderal Ignis', bossId: 'boss_ignis', portrait: './assets/portraits/fenrir.png',
    mix: [['brute', 'exploder'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Api hijau nekrotik itu membakar batu! Fenrir, serang dari sisi bayangannya!' }],
    post: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Zirah tulang Ignis retak! Satu serangan penghabisan lagi untuk menundukkannya!' }],
  },
  {
    s: 3, c: 9, name: 'Penaklukan Naga Bayangan', bossId: 'boss_ignis', portrait: './assets/portraits/ignis.png',
    unlockHero: 'ignis',
    mix: [['runner', 'brute', 'exploder'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Tunduklah pada Gerhana, Ignis—jadilah jenderal pasukan bayanganku!' }],
    post: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/ignis.png', text: 'Jenderal Naga [IGNIS] berhasil diekstraksi! (Karakter Baru Season 3: IGNIS Terbuka!)' }],
  },
  {
    s: 3, c: 10, name: 'Pengorbanan Garan (Finale S3)', bossId: 'boss_vael', portrait: './assets/portraits/garan.png',
    mix: [['brute', 'spitter', 'exploder'], ['brute', 'spitter', 'exploder', 'runner']],
    pre: [
      { speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Kau mengetahui terlalu banyak sejarah terlarang, Wadah Kosong. Akan kuhentikan langkahmu di sini.' },
      { speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Lari ke tangga Lantai 7, Raka, Mina! Biar orang tua ini menahan tebasan cahaya Vael!' },
    ],
    post: [
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'GARAN!! Dia terkurung dalam Kristal Segel Vael... Aku bersumpah akan menghancurkan Vael dan membebaskanmu!' },
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'SEASON 3 SELESAI! Memasuki Lantai 7: MEDAN PERANG ABADI (Season 4 Terbuka!).' },
    ],
  },

  // ================= SEASON 4 (Chapters 31-40: Medan Perang Abadi & Gerbang Emas) =================
  {
    s: 4, c: 1, name: 'Amukan Penguasa Bayangan', bossId: 'boss_korgath', portrait: './assets/portraits/raka.png',
    mix: [['runner', 'brute'], ['brute', 'exploder', 'runner']],
    pre: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Tidak ada lagi kompromi. Setiap penjaga Menara yang menghalangi jalan menyelamatkan Garan akan kusapu bersih!' }],
    post: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Lantai 7 bagian depan runtuh dalam waktu rekor. Pasukan bayangan terus bertambah.' }],
  },
  {
    s: 4, c: 2, name: 'Benteng Besi Lantai 7', bossId: 'boss_korgath', portrait: './assets/portraits/korgath.png',
    mix: [['brute', 'exploder'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Raka, jangan bertarung sendirian terlalu jauh! Aku sedang mempelajari gulungan teknik jiwa peninggalan Garan!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Aku percaya padamu, Mina. Benteng Lantai 7 sudah terbuka!' }],
  },
  {
    s: 4, c: 3, name: 'Panah Jiwa Murni', bossId: 'boss_nyxara', portrait: './assets/portraits/mina.png',
    mix: [['spitter', 'runner'], ['spitter', 'brute', 'runner']],
    pre: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Tanpa sistem Level pun, tekad manusia bisa menjadi senjata! Rasakan ini: [Panah Jiwa Murni]!' }],
    post: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Anomali positif: Serangan jiwa murni Mina mampu menembus perisai entitas Arbiter!' }],
  },
  {
    s: 4, c: 4, name: 'Badai Abu Lantai 8', bossId: 'boss_ignis', portrait: './assets/portraits/jailer.png',
    mix: [['runner', 'exploder', 'spitter'], ['brute', 'exploder', 'runner']],
    pre: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Waktu tersisa kurang dari 12 jam. Kita tembus badai abu Lantai 8 tanpa berhenti!' }],
    post: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Raka! Lihat cermin proyeksi bumi... Gerbang Takhta Emas di atas kota mulai terbuka penuh!' }],
  },
  {
    s: 4, c: 5, name: 'Invasi Gerbang Emas', bossId: 'boss_vael', portrait: './assets/portraits/vael.png',
    mix: [['brute', 'spitter'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'VAEL (PROYEKSI)', portrait: './assets/portraits/vael.png', text: 'Proses Reset dimulai. Seluruh Level pemburu di bumi telah kubekukan.' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Dia membekukan kekuatan para pemburu di kota! Kita harus segera mencapai puncak Lantai 9!' }],
  },
  {
    s: 4, c: 6, name: 'Pertahanan Terakhir Bumi', bossId: 'boss_korgath', portrait: './assets/portraits/kael.png',
    mix: [['brute', 'runner', 'exploder'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Asosiasi Pemburu di bumi berusaha menahan pasukan luar sementara kita mendaki Lantai 9!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Bertahanlah sedikit lagi! Pintu puncak Lantai 9 sudah di depan mata!' }],
  },
  {
    s: 4, c: 7, name: 'Pilar Petir Lantai 9', bossId: 'boss_nyxara', portrait: './assets/portraits/sistem.png',
    mix: [['spitter', 'exploder'], ['brute', 'spitter', 'exploder', 'runner']],
    pre: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Sinkronisasi mendekati 75%. Tekanan energi Lantai 9 sangat ekstrem!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Energi bayangan di tubuhku meluap... Aku bisa merasakan ruang dimensi antara Menara dan kota!' }],
  },
  {
    s: 4, c: 8, name: 'Komandan Arbiter Turun', bossId: 'boss_vael', portrait: './assets/portraits/vael.png',
    mix: [['brute', 'spitter', 'runner'], ['brute', 'exploder', 'spitter']],
    pre: [{ speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Pengawal pribadiku akan menguburmu di ambang Lantai 9, Peringkat Nol!' }],
    post: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Panah Jiwaku mengenai intinya! Raka, habisi sisanya!' }],
  },
  {
    s: 4, c: 9, name: 'Sinkronisasi 75%', bossId: 'boss_ignis', portrait: './assets/portraits/raka.png',
    mix: [['brute', 'exploder', 'runner'], ['brute', 'exploder', 'spitter', 'runner']],
    pre: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Batas dimensi retak! Tumbangkan penjaga segel untuk membuka Kedaulatan Gerhana!' }],
    post: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'SKILL PUNCAK TERBUKA: [Kedaulatan Gerhana]!' }],
  },
  {
    s: 4, c: 10, name: 'Kedaulatan Gerhana (Finale S4)', bossId: 'boss_vael', portrait: './assets/portraits/raka.png',
    mix: [['brute', 'spitter', 'exploder'], ['brute', 'spitter', 'exploder', 'runner']],
    pre: [
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Separuh pasukan bayanganku—terjunlah menembus langit dan lindungi warga kota di bumi! Sisanya, ikut aku mendobrak Takhta Vael!' },
    ],
    post: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'SEASON 4 SELESAI! Gerbang Terakhir Terbuka: LANTAI 10 — RUANG TAKHTA GERHANA (Season 5 Finale Terbuka!).' },
    ],
  },

  // ================= SEASON 5 (Chapters 41-50: Takhta Tanpa Angka — Grand Finale) =================
  {
    s: 5, c: 1, name: 'Tangga Kaca Langit Lt. 10', bossId: 'boss_nyxara', portrait: './assets/portraits/vael.png',
    mix: [['runner', 'spitter', 'brute'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Lantai kaca ini memantulkan seluruh kota di bawah sana... Ini benar-benar puncak Menara Gerhana!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Dan di ujung aula putih-emas itu... Vael sudah menunggu.' }],
  },
  {
    s: 5, c: 2, name: 'Legiun Putih Takhta', bossId: 'boss_korgath', portrait: './assets/portraits/jailer.png',
    mix: [['brute', 'spitter'], ['brute', 'exploder', 'spitter']],
    pre: [{ speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Buktikan bahwa kau bukan sekadar anomali keberuntungan, anak muda.' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Tidak satu pun prajurit bonekamu bisa menghentikan langkah kami!' }],
  },
  {
    s: 5, c: 3, name: 'Duel di Atas Awan', bossId: 'boss_vael', portrait: './assets/portraits/vael.png',
    mix: [['runner', 'exploder', 'spitter'], ['brute', 'spitter', 'runner']],
    pre: [{ speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Cahaya emas melawan bayangan gerhana. Mari kita uji seberapa dalam Wadah Kosongmu!' }],
    post: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Gerakannya melambat! Raka, bidik topeng porselennya!' }],
  },
  {
    s: 5, c: 4, name: 'Topeng Porselen yang Retak', bossId: 'boss_vael', portrait: './assets/portraits/vael.png',
    mix: [['brute', 'exploder'], ['brute', 'spitter', 'exploder']],
    pre: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Belati Taring Naga—belah topeng kepalsuan itu sekarang!!' }],
    post: [
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Topengnya pecah... Wajah itu?! Tanda gerhana yang retak di dahinya?!' },
    ],
  },
  {
    s: 5, c: 5, name: 'Wadah Kosong Pertama', bossId: 'boss_vael', portrait: './assets/portraits/vael.png',
    unlockHero: 'vael',
    mix: [['brute', 'spitter', 'runner'], ['brute', 'exploder', 'spitter']],
    pre: [
      { speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Seribu tahun lalu... akulah pemilik angka nol sepertimu, Raka. Aku gagal menghancurkan Inti Sistem dan diperbudak menjadi pengawas Reset.' },
      { speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Kalahkan aku sepenuhnya! Tunjukkan bahwa generasi ini mampu memutus rantai yang gagal kupatahkan!' },
    ],
    post: [
      { speaker: 'VAEL', portrait: './assets/portraits/vael.png', text: 'Akhirnya aku bebas dari kendali Sistem... Gunakan kekuatan Wadah Pertamaku untuk menghancurkan Architect Core! (Karakter Legendaris Season 5: VAEL Terbuka!)' },
    ],
  },
  {
    s: 5, c: 6, name: 'Kebangkitan Architect Core', bossId: 'boss_architect', portrait: './assets/portraits/sistem.png',
    mix: [['spitter', 'exploder', 'brute'], ['brute', 'exploder', 'spitter']],
    pre: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'DARURAT KOSMIK: [THE ARCHITECT CORE] mengambil alih ruang takhta! Hitung mundur penghapusan bumi: 00:05:00!' },
    ],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Jadi benda raksasa bercahaya itulah pencipta belenggu Level umat manusia!' }],
  },
  {
    s: 5, c: 7, name: 'Lima Menit Terakhir Bumi', bossId: 'boss_architect', portrait: './assets/portraits/sistem.png',
    mix: [['runner', 'exploder', 'spitter'], ['brute', 'exploder', 'spitter', 'runner']],
    pre: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Seluruh menara mulai runtuh! Kita harus menembus cincin pertahanan luarnya!' }],
    post: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Cincin pertama hancur! Fenrir, pimpin seluruh bayangan membuka jalan ke intinya!' }],
  },
  {
    s: 5, c: 8, name: 'Serbuan Seratus Bayangan', bossId: 'boss_architect', portrait: './assets/portraits/fenrir.png',
    mix: [['brute', 'exploder', 'spitter'], ['brute', 'exploder', 'spitter', 'runner']],
    pre: [{ speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Maju semuanya! Jangan biarkan satu pun meriam cahaya itu menghancurkan kota di bawah!' }],
    post: [{ speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Perisai intinya mulai terbuka! Satu celah terakhir tepat di jantung Architect Core!' }],
  },
  {
    s: 5, c: 9, name: 'Sinkronisasi 100%', bossId: 'boss_architect', portrait: './assets/portraits/sistem.png',
    mix: [['brute', 'spitter', 'exploder'], ['brute', 'spitter', 'exploder', 'runner']],
    pre: [
      { speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'Raka, untuk menghapus sistem Level selamanya, aku harus membakar kode intiku bersama Architect Core.' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Terima kasih telah memilihku saat aku bukan siapa-siapa, Eclipse. Mari kita akhiri bersama!' },
    ],
    post: [{ speaker: 'SISTEM ECLIPSE', portrait: './assets/portraits/sistem.png', text: 'SINKRONISASI 100% TERCAPAI. Pertahanan terakhir Architect Core terekspos!' }],
  },
  {
    s: 5, c: 10, name: 'Dunia Tanpa Angka (TAMAT)', bossId: 'boss_architect', portrait: './assets/portraits/raka.png',
    mix: [['brute', 'spitter', 'exploder', 'runner'], ['brute', 'spitter', 'exploder', 'runner']],
    pre: [
      { speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Panah Jiwa Murni—TEMBUS INTINYA SEKARANG!' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Selamat tinggal, Sistem! TEBASAN GERHANA TERAKHIR!!' },
    ],
    post: [
      { speaker: 'GARAN', portrait: './assets/portraits/garan.png', text: 'Kristal segelnya pecah... Aku bebas! Lihatlah langit pagi itu, Nak—Menara Gerhana berubah menjadi hujan cahaya yang memulihkan kota!' },
      { speaker: 'MINA', portrait: './assets/portraits/mina.png', text: 'Raka, lihat pergelangan tangan semua orang! Seluruh angka Level sudah menghilang!' },
      { speaker: 'RAKA', portrait: './assets/portraits/raka.png', text: 'Mulai hari ini... tidak ada lagi manusia yang nilainya ditentukan oleh angka. (SELAMAT! KAMU MENAMATKAN SELURUH 5 SEASON ZERO LEVELING!)' },
    ],
  },
];

export const MISSION_LABELS = {
  RAID:   { badge: '⚔️ BREACH & BOSS', desc: 'Tembus Gerbang Penguat lalu kalahkan Bos Lantai!' },
  HUNT:   { badge: '👑 BURU 3 ELITE',  desc: 'Buru 3 Jenderal Elite Bermahkota & ekstrak bayangannya!' },
  DEFEND: { badge: '💎 JAGA KRISTAL',  desc: 'Lindungi Inti Kristal Jiwa di tengah arena selama 35 detik!' },
  FRENZY: { badge: '🔥 BADAI HORDE',   desc: 'Hancurkan serbuan gerombolan zombie & tong peledak!' },
};

export const STAGES = CHAPTER_SPECS.map((sp, idx) => {
  const seasonMeta = SEASONS[sp.s - 1];
  const bossCfg = BOSSES[sp.bossId] || BOSSES.boss_hound;
  const diffScale = Number((1 + idx * 0.135 + Math.pow(idx, 1.32) * 0.022).toFixed(2));
  const w1Count = 10 + Math.floor(idx * 0.42);
  const w2Count = 13 + Math.floor(idx * 0.52);
  const combatRoomCount = idx < 3 ? 2 : idx < 8 ? 3 : idx < 15 ? 4 : idx < 25 ? 5 : idx < 38 ? 6 : 8;

  // Rotate mission types within each 10-chapter season so consecutive chapters always feel fresh!
  // Ch 1, 2, 7, 8, 10 -> RAID (Breach Bridge + Boss)
  // Ch 3, 6 -> HUNT (Arena Labyrinth: Hunt 3 Crowned Elite Generals + Extract Shadows!)
  // Ch 4, 9 -> DEFEND (Protect Soul Crystal Core for 35s + Final Commander!)
  // Ch 5 -> FRENZY (High-density Zombie Swarm + Explosive Barrel Mayhem!)
  const c = sp.c;
  let missionType = 'RAID';
  if (c === 3 || c === 6) missionType = 'HUNT';
  else if (c === 4 || c === 9) missionType = 'DEFEND';
  else if (c === 5) missionType = 'FRENZY';

  // Biome mechanics per Season (1: barrels, 2: mirror_prisms, 3: poison_swamp, 4: meteor_war, 5: celestial_haste)
  const biomeMap = ['obsidian', 'mirror', 'swamp', 'meteor', 'celestial'];
  const biome = biomeMap[(sp.s - 1) % biomeMap.length];

  return {
    index: idx,
    season: sp.s,
    chapterInSeason: sp.c,
    missionType,
    missionBadge: MISSION_LABELS[missionType].badge,
    biome,
    num: `S${sp.s} • CH.${idx + 1}`,
    name: sp.name,
    theme: seasonMeta.theme,
    bossId: sp.bossId,
    bossLabel: missionType === 'RAID'
      ? `Boss: ${bossCfg.name}`
      : `${MISSION_LABELS[missionType].badge} • ${bossCfg.name}`,
    portrait: sp.portrait,
    diffScale,
    combatRoomCount,
    waves: [
      { count: w1Count, mix: sp.mix[0] },
      { count: w2Count, mix: sp.mix[1] },
    ],
    rewardShards: 18 + idx * 4,
    unlockHero: sp.unlockHero || null,
    preDialogue: sp.pre,
    postDialogue: sp.post,
  };
});
