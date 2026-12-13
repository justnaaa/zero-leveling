import {
  HEROES,
  ZOMBIE_TYPES,
  BOSSES,
  UPGRADES,
  RELICS,
  STAGES,
  MAX_RUN_LEVEL,
  MAX_SKILL_SLOTS,
  MAX_SKILL_STACK,
  calcXpRequired,
} from './data.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

// Senjata visual tiap hero (dipakai untuk ayunan melee, animasi tembak & bentuk proyektil)
const WEAPON_BY_HERO = {
  raka: 'dagger',
  mina: 'arrow',
  kael: 'sword',
  garan: 'spear',
  nyxara: 'crystal',
  damian: 'hammer',
  ignis: 'fireball',
  vael: 'lance',
};

const RANGED_CAST_WEAPON = {
  mina: 'bow',
  nyxara: 'mirror_orb',
  ignis: 'dragon_maw',
  vael: 'cosmic_halo',
};

const MELEE_WAVE_SHAPE = {
  raka: 'shadow_blade',
  kael: 'fire_slash',
  garan: 'lance',
  damian: 'thunder_wave',
};

// Toko pedagang di Ruang Pusaka (item stat permanen melekat pada karakter ke stage berikutnya!)
export const RUN_SHOP = [
  { id: 'heal', icon: '🩸', label: 'Ramuan Darah', sub: '+50% HP Instan', base: 15, step: 5, max: 99, persistent: false },
  { id: 'maxhp', icon: '🛡️', label: 'Zirah Hero', sub: '+22 HP (Permanen)', base: 24, step: 11, max: 10, persistent: true },
  { id: 'atk', icon: '⚔️', label: 'Tempa Senjata', sub: '+8% ATK (Permanen)', base: 28, step: 13, max: 10, persistent: true },
  { id: 'spd', icon: '⚡', label: 'Sepatu Kilat', sub: '+6% Spd (Permanen)', base: 26, step: 11, max: 8, persistent: true },
];

export class GameEngine {
  constructor(canvas, sprites, sound, input, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites;
    this.sound = sound;
    this.input = input;
    this.cb = callbacks;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.running = false;
    this.paused = false;
    this.upgrading = false; // Always false during live combat (100% non-blocking level-ups!)
    this.inCutscene = false;
    this.autoUpgrade = false;

    this.isCoop = false;
    this.isNetClient = false;
    this.selfPlayerId = 'local';

    this.mode = 'story';
    this.stageIndex = 0;
    this.stage = STAGES[0];
    this.missionType = 'RAID'; // 'RAID' | 'HUNT' | 'DEFEND' | 'FRENZY'
    this.biome = 'obsidian';
    this.phase = 'DUNGEON';

    // Soul Knight Multi-Room Dungeon Graph
    this.dungeonFloor = 1;
    this.rooms = [];
    this.corridors = [];
    this.lockedRoomId = -1;
    this.currentRoomId = 0;
    this.floorPortal = null;

    this.time = 0;
    this.lastFrameTs = 0;
    this.shake = 0;
    this.hitStopTimer = 0;
    this.timeStopTimer = 0;
    this.netSnapTimer = 0;
    this.netInputTimer = 0;

    this.player = null;
    this.players = [];
    this.enemies = [];
    this.allies = [];
    this.projectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.crates = [];
    this.barrels = [];
    this.pillars = [];
    this.prisms = [];
    this.hazards = [];
    this.traps = [];
    this.swings = [];
    this.merchants = [];
    this.bossCrystals = [];
    this.bossCrystalTimer = 0;
    this.shrine = null;
    this.soulCore = null;
    this.shadowSouls = [];
    this.lightnings = [];
    this.slashes = [];
    this.telegraphs = [];
    this.floatTexts = [];
    this.particles = [];
    this.pings = [];
    this.gateRows = [];

    this.equippedRelics = [];
    this.ownedRelics = [];
    this.droppedRelicId = null;

    this.pendingLevelUps = 0;
    this.activeUpgradeChoices = null;
    this.upgradeAutoTimer = 0;

    this.waveIndex = 0;
    this.waveRemainingToSpawn = 0;
    this.spawnTimer = 0;
    this.barrelRespawnTimer = 8;
    this.meteorTimer = 4;
    this.elitesToHunt = 0;
    this.elitesHunted = 0;

    this.bossSpawned = false;
    this.activeBoss = null;
    this.victoryTimer = 0;
    this.kills = 0;
    this.shardsEarned = 0;
    this.buffToasts = [];

    this.camera = { x: 0, y: 0, zoom: 1 };

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.width = Math.max(320, window.innerWidth);
    this.height = Math.max(420, window.innerHeight);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;

    const shortSide = Math.min(this.width, this.height);
    this.camera.zoom = clamp(shortSide / 460, 0.78, 1.35);
  }

  _createHeroEntity(id, name, heroId, shopLevels, startLevel, offsetIndex = 0) {
    const heroCfg = HEROES[heroId] || HEROES.raka;
    const hpLv = shopLevels?.hp || 0;
    const atkLv = shopLevels?.atk || 0;
    const spdLv = shopLevels?.spd || 0;
    const xpLv = shopLevels?.xp || 0;
    const maxHp = heroCfg.baseHp + hpLv * 24;

    return {
      id,
      name: name || heroCfg.name,
      cfg: heroCfg,
      x: (offsetIndex - 0.5) * 42,
      y: 20,
      vx: 0,
      vy: 0,
      radius: 16,
      facingX: 0,
      facingY: -1,
      flipX: false,
      level: startLevel,
      xp: 0,
      xpToNext: calcXpRequired(startLevel),
      maxHp,
      hp: maxHp,
      downed: false,
      reviveProgress: 0,
      baseAtk: heroCfg.baseAtk,
      baseAtkBonus: 0,
      atkMult: 1 + atkLv * 0.12,
      atkSpeedMult: 1,
      speedMult: 1 + spdLv * 0.06,
      xpMult: 1 + xpLv * 0.14,
      critChance: heroCfg.id === 'raka' || heroCfg.id === 'vael' ? 0.15 : 0.08,
      critMult: 1.75,
      cdr: 0,
      dashCdr: 0,
      dmgReduction: heroCfg.id === 'garan' || heroCfg.id === 'damian' ? 0.12 : 0,
      hpRegen: 0.5,
      lifeOnKill: 0,
      killCounter: 0,
      pickupRadius: 115,
      shards: 0,
      coins: 0,
      shopBuys: { heal: 0, maxhp: 0, atk: 0, spd: 0 },
      slot: 0,
      hue: 0,
      equippedIds: [],
      ownedIds: [],
      orbitBlades: 0,
      orbitAngle: 0,
      summonDmgMult: 1,
      feverGainMult: 1,
      hasPrismRelic: false,
      upgradeStacks: {},

      // Combo & Eclipse Overdrive Fever
      comboStep: 0,
      comboWindow: 0,
      comboCount: 0,
      comboDecay: 0,
      fever: 0,
      overdriveTimer: 0,
      hasteTimer: 0,
      combatActiveTimer: 0,

      attackTimer: 0,
      dashCdTimer: 0,
      dashActiveTimer: 0,
      dashDirX: 0,
      dashDirY: -1,
      skillCdTimer: 0,
      ultiCdTimer: 0,
      invulnTimer: 1.0,
      hurtFlash: 0,
      animTime: 0,

      remoteInput: { mx: 0, my: 0, atk: false, dash: false, skill: false, ulti: false },
    };
  }

  _applySavedHeroGear(p, gear) {
    if (!p || !gear || typeof gear !== 'object') return;
    const coins = Math.max(0, Math.floor(Number(gear.coins) || 0));
    const hpLv = clamp(Math.floor(Number(gear.maxhp) || 0), 0, 10);
    const atkLv = clamp(Math.floor(Number(gear.atk) || 0), 0, 10);
    const spdLv = clamp(Math.floor(Number(gear.spd) || 0), 0, 8);
    p.coins = coins;
    p.shopBuys = { heal: 0, maxhp: hpLv, atk: atkLv, spd: spdLv };
    if (hpLv > 0) {
      p.maxHp += hpLv * 22;
      p.hp = p.maxHp;
    }
    if (atkLv > 0) p.atkMult += atkLv * 0.08;
    if (spdLv > 0) {
      p.atkSpeedMult += spdLv * 0.06;
      p.speedMult += spdLv * 0.05;
    }
  }

  _extractHeroGear(p) {
    return {
      heroId: p.cfg.id,
      coins: Math.max(0, Math.floor(p.coins || 0)),
      maxhp: clamp(Math.floor(p.shopBuys?.maxhp || 0), 0, 10),
      atk: clamp(Math.floor(p.shopBuys?.atk || 0), 0, 10),
      spd: clamp(Math.floor(p.shopBuys?.spd || 0), 0, 8),
    };
  }

  _emitLocalHeroGear() {
    if (!this.player) return;
    const g = this._extractHeroGear(this.player);
    const sig = `${g.heroId}:${g.coins}:${g.maxhp}:${g.atk}:${g.spd}`;
    if (sig !== this._lastGearSaveSig) {
      this._lastGearSaveSig = sig;
      this.cb.onHeroGearSave?.(g.heroId, g);
    }
  }

  startRun({ mode, stageIndex, heroId, shopLevels, equippedRelics = [], ownedRelics = [], heroGearMap = {}, coop = null }) {
    this.mode = mode;
    this.stageIndex = clamp(stageIndex, 0, STAGES.length - 1);
    this.stage = STAGES[this.stageIndex];
    this.missionType = mode === 'story' ? (this.stage.missionType || 'RAID') : 'RAID';
    this.biome = this.stage.biome || 'obsidian';

    this.equippedRelics = Array.isArray(equippedRelics) ? equippedRelics.slice(0, 2) : [];
    this.ownedRelics = Array.isArray(ownedRelics) ? [...ownedRelics] : [];
    this.droppedRelicId = null;
    this.relicDrops = {};
    this._relicRolled = false;
    this._lastGearSaveSig = '';
    this.isCoop = !!coop;
    this.isNetClient = !!(coop && !coop.isHost);
    this.selfPlayerId = coop ? coop.selfId : 'local';

    const startLevel = (mode === 'story' && this.stageIndex === 0) ? 0 : 1;

    if (this.isCoop && Array.isArray(coop.roster) && coop.roster.length > 0) {
      this.players = coop.roster.map((r, idx) =>
        this._createHeroEntity(r.id, r.name, r.heroId, shopLevels, startLevel, idx)
      );
      this.player = this.players.find((p) => p.id === this.selfPlayerId) || this.players[0];
      this._assignCoopIdentity(coop.roster, heroGearMap);
    } else {
      const soloHero = this._createHeroEntity('local', HEROES[heroId]?.name || 'RAKA', heroId, shopLevels, startLevel, 0.5);
      soloHero.x = 0;
      soloHero.equippedIds = this.equippedRelics;
      soloHero.ownedIds = this.ownedRelics;
      this._applySavedHeroGear(soloHero, heroGearMap?.[soloHero.cfg.id]);
      this.players = [soloHero];
      this.player = soloHero;
    }

    this.enemies = [];
    this.allies = [];
    this.projectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.crates = [];
    this.barrels = [];
    this.pillars = [];
    this.prisms = [];
    this.hazards = [];
    this.traps = [];
    this.swings = [];
    this.merchants = [];
    this.bossCrystals = [];
    this.bossCrystalTimer = 0;
    this.shrine = null;
    this.soulCore = null;
    this.floorPortal = null;
    this.shadowSouls = [];
    this.lightnings = [];
    this.slashes = [];
    this.telegraphs = [];
    this.floatTexts = [];
    this.particles = [];
    this.pings = [];
    this.buffToasts = [];
    this._shopSig = '';
    this.cb.onShopNear?.(null);

    this.pendingLevelUps = 0;
    this.activeUpgradeChoices = null;
    this.upgradeAutoTimer = 0;

    this.dungeonFloor = 1;
    this.kills = 0;
    this.shardsEarned = 0;
    this.waveIndex = 0;
    this.elitesToHunt = 0;
    this.elitesHunted = 0;
    this.bossSpawned = false;
    this.activeBoss = null;
    this.victoryTimer = 0;
    this.shake = 0;
    this.hitStopTimer = 0;
    this.timeStopTimer = 0;
    this.time = 0;
    this.netSnapTimer = 0;
    this.netInputTimer = 0;

    // Build Soul Knight Multi-Room Connected Dungeon!
    this._setupDungeonFloor(1);

    // Apply Equipped Permanent Boss Relics at start of run!
    if (!this.isNetClient) {
      for (const p of this.players) {
        for (const rid of p.equippedIds.slice(0, 2)) {
          const relic = RELICS.find((r) => r.id === rid);
          if (!relic) continue;
          relic.applyStart(p, this);
          if (p === this.player) this.pushBuffToast(`${relic.icon} ${relic.name}`, 3.8);
        }
      }
    }

    this.paused = false;
    this.upgrading = false;
    this.running = true;
    this.input.reset();
    this.cb.onBossUpdate(null);
    this._syncHud();

    this.lastFrameTs = performance.now();
    requestAnimationFrame((ts) => this._loop(ts));
  }

  _assignCoopIdentity(roster, heroGearMap = {}) {
    const HUES = [0, 150, 230, 310];
    const seen = {};
    const validRelic = new Set(RELICS.map((r) => r.id));
    this.players.forEach((p, idx) => {
      const r = roster.find((x) => x.id === p.id) || {};
      p.slot = idx;
      const n = seen[p.cfg.id] || 0;
      seen[p.cfg.id] = n + 1;
      p.hue = HUES[n % HUES.length]; // hero kembar -> skin (warna) berbeda
      const owned = (Array.isArray(r.owned) ? r.owned : []).filter((id) => validRelic.has(id));
      p.ownedIds = owned;
      p.equippedIds = (Array.isArray(r.relics) ? r.relics : []).filter((id) => owned.includes(id)).slice(0, 2);
      const savedGear = p.id === this.selfPlayerId
        ? (heroGearMap?.[p.cfg.id] || r.gear)
        : r.gear;
      this._applySavedHeroGear(p, savedGear);
    });
  }

  _addShards(p, n) {
    if (!p || !n) return;
    p.shards += n;
    this.shardsEarned += n;
  }

  pushBuffToast(text, ttl = 3.2) {
    if (!text) return;
    this.buffToasts.push({ text, life: ttl });
    if (this.buffToasts.length > 3) this.buffToasts.shift();
  }

  _getAvailableUpgrades(p = this.player) {
    const stacks = p?.upgradeStacks || {};
    const chosenIds = Object.keys(stacks).filter((id) => stacks[id] > 0);
    const slotsFull = chosenIds.length >= MAX_SKILL_SLOTS;
    return UPGRADES.filter((u) => {
      const cur = stacks[u.id] || 0;
      if (cur >= MAX_SKILL_STACK) return false;
      if (slotsFull && cur === 0) return false;
      return true;
    });
  }

  _buildDungeonGeometry(stageIdx, floorNum) {
    // Progressive Labyrinth Length: grows longer with Story Chapters AND Free Play Endless Floors!
    const numCombat = this.mode === 'free'
      ? Math.min(8, 2 + Math.floor(floorNum * 0.85))
      : (this.stage?.combatRoomCount || 2);
    const numTreasure = numCombat >= 5 ? 2 : 1;

    // Deterministic PRNG seeded strictly by (stageIdx, floorNum) so Co-op Host & Clients build identical labyrinths
    let seed = (((stageIdx + 1) * 7919) + (floorNum * 3571) + 17) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const STEP = 1040;
    const ov = 80; // > 2x entity clamp margin for seamless doorway transitions
    const cw = 96; // 192px wide stone corridors

    const rooms = [];
    const corridors = [];
    const gateAnchors = [];
    const used = new Set();

    const makeRoom = (kind, label, gx, gy, w, h, cleared = false, extra = {}) => {
      const id = rooms.length;
      const cx = gx * STEP;
      const cy = gy * STEP;
      used.add(`${gx},${gy}`);
      const rm = {
        id,
        kind,
        label,
        gx,
        gy,
        cx,
        cy,
        w,
        h,
        x1: cx - w / 2,
        y1: cy - h / 2,
        x2: cx + w / 2,
        y2: cy + h / 2,
        state: cleared ? 'CLEARED' : 'UNVISITED',
        discovered: cleared || id === 1,
        ...extra,
      };
      rooms.push(rm);
      return rm;
    };

    const connectRooms = (rA, rB, bossGate = false, addPowerGate = false) => {
      if (rA.gx === rB.gx) {
        const north = rA.cy < rB.cy ? rA : rB;
        const south = rA.cy < rB.cy ? rB : rA;
        corridors.push({
          from: rA.id,
          to: rB.id,
          cx: rA.cx,
          x1: rA.cx - cw,
          x2: rA.cx + cw,
          y1: north.y2 - ov,
          y2: south.y1 + ov,
          orient: 'V',
          bossGate,
        });
        if (addPowerGate && !bossGate && gateAnchors.length < 3) {
          gateAnchors.push({ cx: rA.cx, y: Math.round((north.y2 + south.y1) / 2) });
        }
      } else {
        const west = rA.cx < rB.cx ? rA : rB;
        const east = rA.cx < rB.cx ? rB : rA;
        corridors.push({
          from: rA.id,
          to: rB.id,
          cx: Math.round((west.x2 + east.x1) / 2),
          x1: west.x2 - ov,
          x2: east.x1 + ov,
          y1: rA.cy - cw,
          y2: rA.cy + cw,
          orient: 'H',
          bossGate,
        });
      }
    };

    // 1. Room 0: Start Hall at (0, 0)
    const startRoom = makeRoom('START', 'AULA AWAL', 0, 0, 380, 380, true, { depth: 0, archetype: 'START' });

    // 2. Progressive Winding Combat Spine (never steps South, so North is ALWAYS open!)
    const midArchetypes = [
      { archetype: 'TRAP', label: 'LORONG JEBAKAN' },
      { archetype: 'HORDE', label: 'SARANG HORDE' },
      { archetype: 'ELITE', label: 'AULA EKSEKUTOR' },
    ];
    const combatRooms = [];
    let gx = 0;
    let gy = -1;
    let prevRoom = startRoom;
    let horizRun = 0;

    for (let step = 1; step <= numCombat; step++) {
      const isPreBoss = step === numCombat;
      let kind = isPreBoss ? 'COMBAT_B' : 'COMBAT_A';
      let label = 'RUANG PENJAGA';
      let archetype = 'VANGUARD';
      let rw = isPreBoss ? 680 : 620;
      let rh = isPreBoss ? 660 : 580;

      if (isPreBoss) {
        label = 'RUANG MISI';
        archetype = 'MISSION';
      } else if (step > 1) {
        const pick = midArchetypes[(step - 2 + stageIdx + floorNum) % midArchetypes.length];
        archetype = pick.archetype;
        label = `${pick.label} ${step}`;
      }

      const rm = makeRoom(kind, label, gx, gy, rw, rh, false, { depth: step, archetype, isPreBoss });
      const wantGate = prevRoom.gx === gx && (step === 1 || step === Math.ceil(numCombat / 2) + 1);
      connectRooms(prevRoom, rm, false, wantGate);
      combatRooms.push(rm);
      prevRoom = rm;

      if (!isPreBoss) {
        // Choose next grid cell: North (0, -1), East (+1, 0), or West (-1, 0)
        const candidates = [{ nx: gx, ny: gy - 1, dir: 'N' }];
        if (horizRun < 2) {
          if (gx + 1 <= 2 && !used.has(`${gx + 1},${gy}`)) {
            candidates.push({ nx: gx + 1, ny: gy, dir: 'E' }, { nx: gx + 1, ny: gy, dir: 'E' });
          }
          if (gx - 1 >= -2 && !used.has(`${gx - 1},${gy}`)) {
            candidates.push({ nx: gx - 1, ny: gy, dir: 'W' }, { nx: gx - 1, ny: gy, dir: 'W' });
          }
        }
        const chosen = candidates[Math.floor(rand() * candidates.length)];
        horizRun = chosen.dir === 'N' ? 0 : horizRun + 1;
        gx = chosen.nx;
        gy = chosen.ny;
      }
    }

    // 3. Side Treasure & Blood Altar Wings branching off Combat Rooms
    let placedTreasure = 0;
    for (let idx = 0; idx < combatRooms.length && placedTreasure < numTreasure; idx++) {
      if (placedTreasure === 1 && idx < Math.floor(combatRooms.length / 2)) continue;
      const anchor = combatRooms[idx];
      const dirs = rand() < 0.5 ? [1, -1] : [-1, 1];
      for (const dx of dirs) {
        const tx = anchor.gx + dx;
        const ty = anchor.gy;
        if (!used.has(`${tx},${ty}`)) {
          const tLabel = placedTreasure === 0 ? 'RUANG PUSAKA' : 'RUANG RELIQUARY';
          const tr = makeRoom('TREASURE', tLabel, tx, ty, 420, 420, true, {
            depth: anchor.depth,
            archetype: 'TREASURE',
            treasureIdx: placedTreasure,
          });
          connectRooms(anchor, tr, false, false);
          placedTreasure++;
          break;
        }
      }
    }

    // 4. Boss Throne Chamber strictly North of the final Pre-Boss Mission Room
    const preBossRoom = combatRooms[combatRooms.length - 1];
    const bossRoom = makeRoom('BOSS', 'TAHTA BOS', preBossRoom.gx, preBossRoom.gy - 1, 780, 780, false, {
      depth: numCombat + 1,
      archetype: 'BOSS',
    });
    connectRooms(preBossRoom, bossRoom, true, false);

    return { rooms, corridors, gateAnchors };
  }

  _setupDungeonFloor(floorNum = 1) {
    this.phase = 'DUNGEON';
    this.dungeonFloor = floorNum;
    this.lockedRoomId = -1;
    this.currentRoomId = 0;
    this.floorPortal = null;
    this.bossSpawned = false;
    this.activeBoss = null;
    this.soulCore = null;
    this.waveRemainingToSpawn = 0;
    this.enemies = [];
    this.projectiles = [];
    this.enemyProjectiles = [];
    this.telegraphs = [];
    this.shadowSouls = [];
    this.bossCrystals = [];

    const { rooms, corridors, gateAnchors } = this._buildDungeonGeometry(this.stageIndex, floorNum);
    this.rooms = rooms;
    this.corridors = corridors;

    // Position players in Room 0 (Start Hall)
    const r0 = this.rooms[0];
    this.players.forEach((p, idx) => {
      p.x = r0.cx + (this.players.length === 1 ? 0 : (idx - (this.players.length - 1) / 2) * 46);
      p.y = r0.cy + 40;
      p.facingX = 0;
      p.facingY = -1;
      p.invulnTimer = 1.0;
      if (p.downed) {
        p.downed = false;
        p.hp = Math.round(p.maxHp * 0.6);
      }
    });
    this.allies.forEach((a, i) => {
      const owner = a.owner || this.player;
      const ang = (i / Math.max(1, this.allies.length)) * Math.PI * 2;
      a.x = owner.x + Math.cos(ang) * 44;
      a.y = owner.y + Math.sin(ang) * 44;
    });

    this.camera.x = r0.cx;
    this.camera.y = r0.cy;

    // Shootable Dual Power-Gates placed seamlessly inside North Corridors!
    const gateTemplates = [
      {
        left:  { kind: 'atk', val: 18, step: 3, label: 'ATK' },
        right: { kind: 'atk', val: -10, step: 5, label: 'ATK (Tembak!)' },
      },
      {
        left:  { kind: 'wolf', val: 1, step: 0, label: 'FENRIR +1' },
        right: { kind: 'orb',  val: 1, step: 0, label: 'ORBIT +1' },
      },
    ];
    this.gateRows = gateAnchors.map((anc, idx) => {
      const tpl = gateTemplates[idx % gateTemplates.length];
      return {
        cx: anc.cx,
        y: anc.y,
        triggered: false,
        left:  { ...tpl.left,  x1: anc.cx - 88, x2: anc.cx - 4, flash: 0 },
        right: { ...tpl.right, x1: anc.cx + 4,  x2: anc.cx + 88, flash: 0 },
      };
    });

    // Populate Tactical Pillars, Biome Features, Treasure Room & Explosive Barrels across rooms!
    this._initStaticDungeonProps();

    if (floorNum > 1) {
      this.sound.playLevelUp();
      this.addFloatText(r0.cx, r0.cy - 30, `🌀 LANTAI LABIRIN ${floorNum}!`, '#fde047', 17);
    }
  }

  _initStaticDungeonProps() {
    this.pillars = [];
    this.prisms = [];
    this.hazards = [];
    this.traps = [];

    const combatRooms = this.rooms.filter((r) => r.kind === 'COMBAT_A' || r.kind === 'COMBAT_B');
    const treasureRooms = this.rooms.filter((r) => r.kind === 'TREASURE');
    const bossRoom = this.rooms.find((r) => r.kind === 'BOSS');

    for (const r of combatRooms) {
      const px = r.kind === 'COMBAT_B' ? 180 : 148;
      const py = r.kind === 'COMBAT_B' ? 160 : 124;
      const rad = r.kind === 'COMBAT_B' ? 25 : 24;
      this.pillars.push(
        { x: r.cx - px, y: r.cy - py, radius: rad },
        { x: r.cx + px, y: r.cy - py, radius: rad },
        { x: r.cx - px, y: r.cy + py, radius: rad },
        { x: r.cx + px, y: r.cy + py, radius: rad }
      );

      if (this.biome === 'mirror') {
        if (r.kind === 'COMBAT_B') {
          this.prisms.push({ x: r.cx - 200, y: r.cy, radius: 22, cd: 0 }, { x: r.cx + 200, y: r.cy, radius: 22, cd: 0 });
        } else {
          this.prisms.push({ x: r.cx, y: r.cy, radius: 21, cd: 0 });
        }
      } else if (this.biome === 'swamp') {
        if (r.kind === 'COMBAT_B') {
          this.hazards.push({ kind: 'poison', x: r.cx - 140, y: r.cy - 110, radius: 72 }, { kind: 'poison', x: r.cx + 140, y: r.cy + 110, radius: 72 });
        } else {
          this.hazards.push({ kind: 'poison', x: r.cx, y: r.cy, radius: 66 });
        }
      } else if (this.biome === 'celestial') {
        this.hazards.push({ kind: 'haste', x: r.cx, y: r.cy, radius: 52 });
      }

      // Floor Rune Spike Traps in TRAP rooms & deeper Mission rooms!
      if (r.archetype === 'TRAP') {
        const spots = [
          [r.cx - 95, r.cy],
          [r.cx + 95, r.cy],
          [r.cx, r.cy - 95],
          [r.cx, r.cy + 95],
        ];
        spots.forEach(([tx, ty], i) => {
          this.traps.push({ x: tx, y: ty, radius: 38, timer: (i % 2) * 1.8, state: 'SAFE', hitCd: 0 });
        });
      } else if (r.kind === 'COMBAT_B' && (this.stageIndex >= 2 || this.dungeonFloor >= 2) && this.missionType !== 'DEFEND') {
        this.traps.push(
          { x: r.cx - 120, y: r.cy + 10, radius: 38, timer: 0.4, state: 'SAFE', hitCd: 0 },
          { x: r.cx + 120, y: r.cy - 10, radius: 38, timer: 2.2, state: 'SAFE', hitCd: 0 }
        );
      }
    }

    if (bossRoom) {
      this.pillars.push(
        { x: bossRoom.cx - 210, y: bossRoom.cy - 210, radius: 26 },
        { x: bossRoom.cx + 210, y: bossRoom.cy - 210, radius: 26 },
        { x: bossRoom.cx - 210, y: bossRoom.cy + 210, radius: 26 },
        { x: bossRoom.cx + 210, y: bossRoom.cy + 210, radius: 26 }
      );
      if (this.biome === 'mirror') this.prisms.push({ x: bossRoom.cx, y: bossRoom.cy - 180, radius: 22, cd: 0 });
      if (this.biome === 'celestial') this.hazards.push({ kind: 'haste', x: bossRoom.cx, y: bossRoom.cy + 190, radius: 56 });
    }

    this.merchants = treasureRooms.map((tr) => ({ x: tr.cx, y: tr.cy + 150, radius: 46 }));

    if (this.isNetClient) return;

    this.crates = [];
    const barrelCoords = [];

    for (const r of combatRooms) {
      this.crates.push({ x: r.cx - (r.w / 2 - 75), y: r.cy - (r.h / 2 - 75), hp: 28, maxHp: 28, radius: 18, flash: 0 });
      barrelCoords.push([r.cx - 125, r.cy], [r.cx + 125, r.cy]);
      if (r.archetype === 'HORDE' || (r.kind === 'COMBAT_B' && this.missionType === 'FRENZY')) {
        barrelCoords.push([r.cx - 200, r.cy + 130], [r.cx + 200, r.cy + 130], [r.cx, r.cy - 165]);
      }
    }

    treasureRooms.forEach((tr, idx) => {
      this.crates.push(
        { x: tr.cx - 115, y: tr.cy - 105, hp: 24, maxHp: 24, radius: 18, flash: 0 },
        { x: tr.cx + 115, y: tr.cy - 105, hp: 24, maxHp: 24, radius: 18, flash: 0 },
        { x: tr.cx - 115, y: tr.cy + 105, hp: 24, maxHp: 24, radius: 18, flash: 0 }
      );
      this.pickups.push({ kind: 'chest', x: tr.cx + 110, y: tr.cy + 105, shards: 8 });
      if (idx === 0) {
        this.shrine = { x: tr.cx, y: tr.cy, radius: 46, charge: 0, used: false };
      } else {
        this.pickups.push({ kind: 'chest', x: tr.cx, y: tr.cy, shards: 10 });
        this.pickups.push({ kind: 'heal', x: tr.cx, y: tr.cy - 54, val: 45 });
      }
    });

    if (bossRoom) {
      barrelCoords.push([bossRoom.cx - 180, bossRoom.cy], [bossRoom.cx + 180, bossRoom.cy]);
    }
    this.barrels = barrelCoords.map(([bx, by]) => ({ x: bx, y: by, hp: 18, radius: 16, flash: 0 }));
  }

  stop() {
    this.running = false;
    this.input.reset();
  }

  setPaused(flag) {
    if (this.isCoop) return;
    this.paused = flag;
    this.input.reset();
  }

  setCutscene(flag) {
    this.inCutscene = flag;
    this.input.reset();
  }

  setAutoUpgrade(flag) {
    this.autoUpgrade = !!flag;
    if (this.autoUpgrade && this.activeUpgradeChoices?.length) {
      this.pickSmartUpgrade();
    }
  }

  pickSmartUpgrade(drainAllQueued = false) {
    let safety = 0;
    do {
      if (!this.activeUpgradeChoices?.length) break;
      const stacks = this.player?.upgradeStacks || {};
      let best = this.activeUpgradeChoices[0];
      let bestScore = -1;
      for (const u of this.activeUpgradeChoices) {
        const cur = stacks[u.id] || 0;
        const score = cur === 2 ? 100 : cur === 1 ? 50 : Math.random() * 10;
        if (score > bestScore) {
          bestScore = score;
          best = u;
        }
      }
      this.applyUpgrade(best, true);
      safety++;
    } while (drainAllQueued && this.activeUpgradeChoices && safety < 20);
  }

  receiveRemoteInput(peerId, pkt) {
    if (!this.isCoop || this.isNetClient) return;
    const p = this.players.find((item) => item.id === peerId);
    if (!p || !pkt) return;
    p.remoteInput.mx = clamp(Number(pkt.mx) || 0, -1, 1);
    p.remoteInput.my = clamp(Number(pkt.my) || 0, -1, 1);
    p.remoteInput.atk = !!pkt.atk;
    if (pkt.dash) p.remoteInput.dash = true;
    if (pkt.skill) p.remoteInput.skill = true;
    if (pkt.ulti) p.remoteInput.ulti = true;
  }

  receiveRemoteUpgrade(peerId, upgradeId) {
    if (!this.isCoop || this.isNetClient) return;
    const p = this.players.find((item) => item.id === peerId);
    const upg = p ? this._getAvailableUpgrades(p).find((u) => u.id === upgradeId) : null;
    if (p && upg) {
      this._applyUpgradeToHero(p, upg);
      p.invulnTimer = Math.max(p.invulnTimer, 0.7);
      this.addFloatText(p.x, p.y - 30, `${p.name}: ${upg.icon}`, '#fde047', 13);
    }
  }

  receiveCoopSignal(peerId, sig) {
    if (!this.isCoop || this.isNetClient || !sig) return;
    const sender = this.players.find((p) => p.id === peerId) || this.player;
    if (!sender) return;
    if (sig.kind === 'ping') {
      this.pings.push({
        x: sender.x,
        y: sender.y,
        name: sender.name,
        text: sig.text || '📍 SINI!',
        color: sig.color || '#fde047',
        life: 4.5,
      });
      if (this.pings.length > 6) this.pings.shift();
      this.sound.playGem?.();
      this.addFloatText(sender.x, sender.y - 44, `${sender.name}: ${sig.text || '📍 SINI!'}`, '#fde047', 14);
    } else if (sig.kind === 'emote') {
      this.sound.playGem?.();
      this.addFloatText(sender.x, sender.y - 50, `${sig.text || '⚡'} (${sender.name})`, '#7dd3fc', 15);
    } else if (sig.kind === 'rally' && this.lockedRoomId === -1) {
      this.rallyTeammates(sender);
    }
  }

  rallyTeammates(anchor = this.player) {
    if (!this.isCoop || this.isNetClient || !anchor || this.lockedRoomId >= 0) return;
    let moved = false;
    this.players.forEach((p, idx) => {
      if (p === anchor) return;
      if (dist(p.x, p.y, anchor.x, anchor.y) > 140) {
        const a = (idx / Math.max(1, this.players.length)) * Math.PI * 2;
        p.x = anchor.x + Math.cos(a) * 44;
        p.y = anchor.y + Math.sin(a) * 44;
        this._clampEntityToDungeon(p, 5);
        p.invulnTimer = Math.max(p.invulnTimer, 0.9);
        this._spawnBurst(p.x, p.y, '#38bdf8', 12);
        moved = true;
      }
    });
    if (moved) {
      this.sound.playDash?.();
      this.addFloatText(anchor.x, anchor.y - 40, '🧲 TIM BERKUMPUL!', '#38bdf8', 15);
    }
  }

  _coopHpMult() {
    return 1 + Math.max(0, this.players.length - 1) * 0.55;
  }

  _coopAtkMult() {
    return 1 + Math.max(0, this.players.length - 1) * 0.14;
  }

  _floorDiffMult() {
    return this.mode === 'free' ? Math.min(4.5, 1 + (this.dungeonFloor - 1) * 0.38) : 1.0;
  }

  _levelDiffMult() {
    if (!this.players.length) return 1.0;
    const avgLv = this.players.reduce((acc, p) => acc + (p.level || 1), 0) / this.players.length;
    return 1 + Math.max(0, avgLv - 1) * 0.065;
  }

  // ================= MULTI-ROOM DUNGEON WALKABILITY & ROOM TRIGGERS =================

  _getWalkableRects() {
    if (this.lockedRoomId >= 0) {
      const lr = this.rooms[this.lockedRoomId];
      return lr ? [lr] : this.rooms;
    }
    const preBoss = this.rooms.find((r) => r.isPreBoss);
    const preBossCleared = !preBoss || preBoss.state === 'CLEARED';
    const activeCorridors = preBossCleared
      ? this.corridors
      : this.corridors.filter((c) => !c.bossGate);
    return [...this.rooms, ...activeCorridors];
  }

  _isPointInWalkable(x, y, margin = 4) {
    const rects = this._getWalkableRects();
    for (const r of rects) {
      if (x >= r.x1 + margin && x <= r.x2 - margin && y >= r.y1 + margin && y <= r.y2 - margin) {
        return true;
      }
    }
    return false;
  }

  _clampEntityToDungeon(ent, pad = 5) {
    // Pillar sliding collision first
    for (const pil of this.pillars) {
      const dx = ent.x - pil.x;
      const dy = ent.y - pil.y;
      const d = Math.hypot(dx, dy);
      const minD = ent.radius + pil.radius;
      if (d > 0.01 && d < minD) {
        ent.x = pil.x + (dx / d) * minD;
        ent.y = pil.y + (dy / d) * minD;
      }
    }

    const m = ent.radius + pad;
    const rects = this._getWalkableRects();

    // Fast path: already strictly inside at least one walkable zone
    for (const r of rects) {
      if (ent.x >= r.x1 + m && ent.x <= r.x2 - m && ent.y >= r.y1 + m && ent.y <= r.y2 - m) {
        return;
      }
    }

    // Smooth projection onto nearest walkable inner box (zero corner-snagging!)
    let bestX = ent.x;
    let bestY = ent.y;
    let bestD2 = Infinity;
    for (const r of rects) {
      const sx1 = Math.min(r.x1 + m, (r.x1 + r.x2) / 2);
      const sx2 = Math.max(r.x2 - m, (r.x1 + r.x2) / 2);
      const sy1 = Math.min(r.y1 + m, (r.y1 + r.y2) / 2);
      const sy2 = Math.max(r.y2 - m, (r.y1 + r.y2) / 2);
      const cx = clamp(ent.x, sx1, sx2);
      const cy = clamp(ent.y, sy1, sy2);
      const d2 = (ent.x - cx) * (ent.x - cx) + (ent.y - cy) * (ent.y - cy);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = cx;
        bestY = cy;
      }
    }
    ent.x = bestX;
    ent.y = bestY;
  }

  _findRoomContaining(x, y, inset = 0) {
    for (const r of this.rooms) {
      if (x >= r.x1 + inset && x <= r.x2 - inset && y >= r.y1 + inset && y <= r.y2 - inset) {
        return r;
      }
    }
    return null;
  }

  _discoverAdjacentRooms(roomId) {
    const r = this.rooms[roomId];
    if (r) r.discovered = true;
    for (const c of this.corridors) {
      if (c.from === roomId && this.rooms[c.to]) this.rooms[c.to].discovered = true;
      if (c.to === roomId && this.rooms[c.from]) this.rooms[c.from].discovered = true;
    }
  }

  _checkDungeonRoomTransitions(dt) {
    // Track current room for local player & reveal adjacent rooms on minimap
    const localRoom = this._findRoomContaining(this.player.x, this.player.y, 0);
    if (localRoom) {
      this.currentRoomId = localRoom.id;
      this._discoverAdjacentRooms(localRoom.id);
    }

    // Free Play Floor Portal check
    if (this.floorPortal && this.lockedRoomId === -1) {
      for (const p of this.players) {
        if (!p.downed && dist(p.x, p.y, this.floorPortal.x, this.floorPortal.y) <= 48) {
          this._setupDungeonFloor(this.dungeonFloor + 1);
          return;
        }
      }
    }

    // If no room is locked, check if any living hero entered an UNVISITED Combat or Boss room!
    if (this.lockedRoomId === -1) {
      for (const p of this.players) {
        if (p.downed) continue;
        const r = this._findRoomContaining(p.x, p.y, 44);
        if (r && r.state === 'UNVISITED') {
          this._activateCombatRoom(r);
          break;
        }
      }
      return;
    }

    // Update active locked room encounter!
    const room = this.rooms[this.lockedRoomId];
    if (!room) {
      this.lockedRoomId = -1;
      return;
    }

    if (room.kind === 'COMBAT_B' && this.missionType === 'DEFEND' && this.soulCore) {
      if (this.soulCore.hurtFlash > 0) this.soulCore.hurtFlash -= dt;
      this.soulCore.timer -= dt;
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.length < 20) {
        this.spawnTimer = 0.9;
        this._spawnZombieInRoom(room, Math.random() < 0.12);
      }
      if (this.soulCore.timer <= 0) {
        this.soulCore = null;
        this.waveRemainingToSpawn = 0;
        for (const e of [...this.enemies]) {
          if (!e.isBoss) this._damageEnemy(e, 99999, true, 0, 0, this.player);
        }
        this._unlockCurrentRoom(room, '💎 KRISTAL AMAN! GERBANG BOS TERBUKA!');
      }
      return;
    }

    if (room.kind === 'COMBAT_B' && this.missionType === 'HUNT') {
      if (this.waveRemainingToSpawn > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnTimer = 1.1;
          this._spawnZombieInRoom(room, false);
          this.waveRemainingToSpawn--;
        }
      }
      if (this.elitesHunted >= this.elitesToHunt && this.enemies.length === 0) {
        this._unlockCurrentRoom(room, '👑 3 ELITE TUMBANG! GERBANG BOS TERBUKA!');
      } else if (this.elitesHunted >= this.elitesToHunt && this.waveRemainingToSpawn > 0) {
        this.waveRemainingToSpawn = 0;
      }
      return;
    }

    // Standard room wave spawning (COMBAT_A, RAID/FRENZY COMBAT_B, or BOSS minions)
    if (this.waveRemainingToSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const isFastSwarm = room.archetype === 'HORDE' || (this.missionType === 'FRENZY' && room.kind === 'COMBAT_B');
        this.spawnTimer = isFastSwarm ? 0.25 : 0.48;
        const batch = Math.min(this.waveRemainingToSpawn, isFastSwarm ? 3 : 2);
        for (let k = 0; k < batch; k++) {
          this._spawnZombieInRoom(room, false);
          this.waveRemainingToSpawn--;
        }
      }
    } else if (this.enemies.length === 0) {
      if (room.kind === 'BOSS') {
        if (this.mode === 'story') {
          for (const pk of this.pickups) {
            pk.x += (this.player.x - pk.x) * Math.min(1, dt * 14);
            pk.y += (this.player.y - pk.y) * Math.min(1, dt * 14);
          }
          this.victoryTimer += dt;
          if (this.victoryTimer >= 0.65) {
            for (const pk of this.pickups) {
              if (pk.kind === 'xp') this._addShards(this._nearestLivingHero(pk.x, pk.y), pk.shards || 0);
            }
            this.pickups = [];
            this._finishStage(true);
          }
        } else {
          // Free Play: Unlock Boss Room & open Floor +1 Portal!
          this._unlockCurrentRoom(room, `🏆 LANTAI ${this.dungeonFloor} BERSIH! MASUKI PORTAL!`);
          this.floorPortal = { x: room.cx, y: room.cy };
        }
      } else {
        const msg = room.isPreBoss
          ? '🔓 GERBANG RUANG BOS TERBUKA!'
          : `🔓 ${room.label} BERSIH! LANJUTKAN!`;
        this._unlockCurrentRoom(room, msg);
      }
    }
  }

  _roomDiffScale(room) {
    const depthBonus = 1 + Math.max(0, ((room?.depth || 1) - 1)) * 0.13;
    return this._floorDiffMult() * this._levelDiffMult() * depthBonus;
  }

  _activateCombatRoom(room) {
    room.state = 'LOCKED';
    room.discovered = true;
    this.lockedRoomId = room.id;
    this._discoverAdjacentRooms(room.id);
    this.sound.hapticImpact();
    this.sound.playSkill();

    // Soul Knight Co-op Rally: pull any teammates & allies cleanly inside the locked room!
    for (const p of this.players) {
      if (p.x < room.x1 + 42 || p.x > room.x2 - 42 || p.y < room.y1 + 42 || p.y > room.y2 - 42) {
        p.x = clamp(p.x, room.x1 + 56, room.x2 - 56);
        p.y = clamp(p.y, room.y1 + 56, room.y2 - 56);
        p.invulnTimer = Math.max(p.invulnTimer, 0.85);
      }
    }
    for (const a of this.allies) {
      const ow = a.owner || this.player;
      if (a.x < room.x1 + 30 || a.x > room.x2 - 30 || a.y < room.y1 + 30 || a.y > room.y2 - 30) {
        a.x = ow.x + (Math.random() - 0.5) * 30;
        a.y = ow.y + (Math.random() - 0.5) * 30;
      }
    }

    const coopScale = 1 + (this.players.length - 1) * 0.38;
    const depthWaveBonus = 1 + Math.max(0, (room.depth || 1) - 1) * 0.1;
    const rmScale = this._roomDiffScale(room);
    this.waveIndex += 1;

    if (room.kind === 'COMBAT_A') {
      const wIdx = Math.min((this.stage.waves?.length || 1) - 1, (room.depth || 1) > 2 ? 1 : 0);
      const wCfg = this.stage.waves[wIdx] || { count: 11, mix: ['walker', 'runner'] };
      this.currentWaveMix = wCfg.mix;

      if (room.archetype === 'ELITE') {
        this.waveRemainingToSpawn = Math.max(7, Math.round(wCfg.count * 0.9 * depthWaveBonus * coopScale));
        this.spawnTimer = 0.2;
        this._spawnZombieInRoom(room, true);
        this._spawnZombieInRoom(room, true);
        this.addFloatText(room.cx, room.cy - 44, '👑⚡ SERGAP 2 JENDERAL MUTASI!', '#fde047', 16);
      } else if (room.archetype === 'HORDE') {
        this.waveRemainingToSpawn = Math.max(10, Math.round(wCfg.count * 1.45 * depthWaveBonus * coopScale));
        this.spawnTimer = 0.12;
        this._spawnZombieInRoom(room, true);
        this.addFloatText(room.cx, room.cy - 44, '🔥 SERBUAN HORDE MENGGILA!', '#fb923c', 16);
      } else if (room.archetype === 'TRAP') {
        this.waveRemainingToSpawn = Math.max(7, Math.round(wCfg.count * 0.95 * depthWaveBonus * coopScale));
        this.spawnTimer = 0.15;
        this._spawnZombieInRoom(room, true);
        this.addFloatText(room.cx, room.cy - 44, '⚠️ AWAS JEBAKAN DURI RUNE!', '#f87171', 16);
      } else {
        this.waveRemainingToSpawn = Math.max(7, Math.round(wCfg.count * 0.92 * depthWaveBonus * coopScale));
        this.spawnTimer = 0.15;
        this._spawnZombieInRoom(room, true);
        this.addFloatText(room.cx, room.cy - 40, '🔒 RUANG PENJAGA TERKUNCI!', '#fde047', 16);
      }
    } else if (room.kind === 'COMBAT_B') {
      const w1 = this.stage.waves[1] || { count: 14, mix: ['walker', 'runner', 'brute'] };
      this.currentWaveMix = w1.mix;

      if (this.missionType === 'DEFEND') {
        const coreHp = Math.round(820 * (this.stage.diffScale || 1) * this._floorDiffMult());
        this.soulCore = { x: room.cx, y: room.cy, radius: 30, hp: coreHp, maxHp: coreHp, timer: 24.0, hurtFlash: 0 };
        this.waveRemainingToSpawn = 999;
        this.spawnTimer = 0.3;
        this.addFloatText(room.cx, room.cy - 54, '💎 LINDUNGI INTI JIWA (24 DETIK)!', '#38bdf8', 16);
      } else if (this.missionType === 'HUNT') {
        this.elitesToHunt = 3;
        this.elitesHunted = 0;
        const spots = [
          [room.cx - 210, room.cy - 180],
          [room.cx + 210, room.cy - 180],
          [room.cx, room.cy - 220],
        ];
        const eTypes = ['brute', 'spitter', 'runner'];
        spots.forEach(([ex, ey], i) => {
          this._spawnZombie(eTypes[i], ex, ey, rmScale * 1.25, true, true);
          this._spawnZombie('walker', ex + 34, ey + 22, rmScale, false);
        });
        this.waveRemainingToSpawn = Math.round(8 * depthWaveBonus * coopScale);
        this.spawnTimer = 0.8;
        this.addFloatText(room.cx, room.cy - 46, '👑 BURU 3 JENDERAL ELITE!', '#fde047', 16);
      } else {
        const frenzyMult = this.missionType === 'FRENZY' ? 1.7 : 1.08;
        this.waveRemainingToSpawn = Math.max(9, Math.round(w1.count * frenzyMult * depthWaveBonus * coopScale));
        this.spawnTimer = 0.15;
        this._spawnZombieInRoom(room, true);
        if (room.depth >= 4) this._spawnZombieInRoom(room, true);
        this.addFloatText(
          room.cx,
          room.cy - 46,
          this.missionType === 'FRENZY' ? '🔥 BADAI HORDE & TONG PELEDAK!' : '🔒 RUANG MISI TERKUNCI!',
          '#fde047',
          16
        );
      }
    } else if (room.kind === 'BOSS') {
      const bossKeys = Object.keys(BOSSES);
      const bossId = this.mode === 'story'
        ? this.stage.bossId
        : bossKeys[(this.stageIndex + this.dungeonFloor - 1) % bossKeys.length];
      // Opsi 3 (Ringan): pangkas sedikit pengali ganda depth/level (~15%) agar tetap menantang tapi tidak terlalu alot
      const bossScale = this._floorDiffMult()
        * (1 + (this._levelDiffMult() - 1) * 0.55)
        * (1 + Math.max(0, (room.depth || 1) - 1) * 0.04)
        * 0.88;
      this._spawnStageBossInRoom(bossId, room, bossScale);
      this.waveRemainingToSpawn = Math.round((3 + Math.floor((room.depth || 3) / 3)) * coopScale);
      this.currentWaveMix = this.stage.waves[1]?.mix || ['runner', 'walker'];
      this.spawnTimer = 1.4;
    }
    this._syncHud();
  }

  _unlockCurrentRoom(room, bannerText) {
    room.state = 'CLEARED';
    this.lockedRoomId = -1;
    this.sound.playGate(true);
    this.sound.hapticImpact();
    this._spawnBurst(room.cx, room.cy, '#4ade80', 20);
    this.addFloatText(this.player.x, this.player.y - 42, bannerText, '#4ade80', 16);

    // Room-clear reward drops!
    this.pickups.push({ kind: 'heal', x: room.cx - 18, y: room.cy, val: 32 });
    this.pickups.push({ kind: 'coin', x: room.cx, y: room.cy + 22, val: this._coinValue(8) });
    this.pickups.push({ kind: 'xp', x: room.cx + 18, y: room.cy, val: 34, shards: 4 });
    // Spawn Pre-Boss Merchant Camp inside Mission Room right before Boss Gate!
    if (room.isPreBoss) {
      const mx = room.cx + 165;
      const my = room.y1 + 92;
      if (!this.merchants.some((m) => dist(m.x, m.y, mx, my) < 40)) {
        this.merchants.push({ x: mx, y: my, radius: 48 });
        this.addFloatText(mx, my - 34, '🛒 PEDAGANG MEDIS MUNCUL!', '#fde047', 14);
      }
    }
    this._syncHud();
  }

  _spawnZombieInRoom(room, isElite = false) {
    const mix = this.currentWaveMix || ['walker', 'runner'];
    const typeId = mix[Math.floor(Math.random() * mix.length)];
    const margin = 52;
    let zx = room.cx;
    let zy = room.cy;
    for (let tries = 0; tries < 8; tries++) {
      const rx = room.x1 + margin + Math.random() * (room.w - margin * 2);
      const ry = room.y1 + margin + Math.random() * (room.h - margin * 2);
      const nearP = this._nearestLivingHero(rx, ry);
      zx = rx;
      zy = ry;
      if (dist(rx, ry, nearP.x, nearP.y) >= 165) break;
    }
    const eliteChance = 0.06 + Math.min(0.12, (room.depth || 1) * 0.015);
    this._spawnZombie(typeId, zx, zy, this._roomDiffScale(room), isElite || Math.random() < eliteChance);
  }

  _spawnZombie(typeId, x, y, waveScale = 1, isElite = false, isHuntTarget = false) {
    const cfg = ZOMBIE_TYPES[typeId] || ZOMBIE_TYPES.walker;
    const frenzyHpMod = (this.missionType === 'FRENZY' && !isElite) ? 0.68 : 1.0;
    const eliteMult = isElite ? 2.65 : 1.0;
    const diff = (this.stage.diffScale || 1) * waveScale;
    const hpMult = diff * this._coopHpMult() * frenzyHpMod * eliteMult;
    const affixes = ['BLITZ', 'FROST', 'MOLTEN', 'BERSERK'];
    const affix = isElite ? affixes[Math.floor(Math.random() * affixes.length)] : null;
    const berserkSpd = affix === 'BERSERK' ? 1.18 : 1.0;

    this.enemies.push({
      uid: 'e_' + Math.random().toString(36).slice(2, 8),
      isBoss: false,
      isElite,
      affix,
      affixTimer: 1.6 + Math.random() * 1.1,
      enraged: false,
      isHuntTarget,
      typeId: cfg.id,
      cfg,
      sprite: cfg.sprite,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: Math.round(cfg.radius * (isElite ? 1.25 : 1)),
      scale: Number((cfg.scale * (isElite ? 1.3 : 1)).toFixed(2)),
      maxHp: Math.max(14, Math.round(cfg.hp * hpMult)),
      hp: Math.max(14, Math.round(cfg.hp * hpMult)),
      atk: Math.round(cfg.atk * Math.pow(diff, 0.58) * this._coopAtkMult() * (isElite ? 1.28 : 1)),
      speed: cfg.speed * (1 + Math.min(0.48, (diff - 1) * 0.11)) * (isElite ? 1.14 : 1) * berserkSpd,
      xp: Math.round(cfg.xp * (1 + (diff - 1) * 0.25) * (isElite ? 2.6 : 1)),
      shards: cfg.shards * (isElite ? 4 : 1),
      knockResist: isElite ? 0.6 : (cfg.knockResist || 0),
      ranged: !!cfg.ranged,
      explodes: !!cfg.explodes,
      shootTimer: 1.3 + Math.random() * 1.2,
      fuseTimer: 0,
      fusing: false,
      slowTimer: 0,
      hurtFlash: 0,
      flipX: false,
      animTime: Math.random() * 5,
    });
  }

  _spawnStageBossInRoom(bossId, room, extraMult = 1) {
    const cfg = BOSSES[bossId] || BOSSES.boss_hound;
    this.bossSpawned = true;
    this.sound.playBossWarn();

    const diff = (this.stage.diffScale || 1) * extraMult;
    const hpMult = diff * this._coopHpMult();
    const bx = room.cx;
    const by = room.y1 + 140;

    const boss = {
      uid: 'boss_' + Date.now(),
      isBoss: true,
      enraged: false,
      cfg,
      sprite: cfg.sprite,
      name: cfg.name,
      portrait: cfg.portrait,
      pattern: cfg.pattern,
      x: bx,
      y: by,
      vx: 0,
      vy: 0,
      radius: cfg.radius,
      scale: cfg.scale,
      maxHp: Math.round(cfg.hp * hpMult),
      hp: Math.round(cfg.hp * hpMult),
      atk: Math.round(cfg.atk * Math.pow(diff, 0.55) * this._coopAtkMult()),
      speed: cfg.speed * 0.78 * (1 + Math.min(0.14, (diff - 1) * 0.03)),
      xp: Math.round(cfg.xp * (1 + (diff - 1) * 0.25)),
      shards: cfg.shards,
      knockResist: 0.85,
      actionTimer: 2.0,
      windupTimer: 0,
      windupMax: 0.68,
      windupAngle: 0,
      chargeTimer: 0,
      chargeVx: 0,
      chargeVy: 0,
      exhaustTimer: 0,
      stunTimer: 0,
      castStep: 0,
      slowTimer: 0,
      hurtFlash: 0,
      flipX: false,
      animTime: 0,
    };
    this.enemies.push(boss);
    this.activeBoss = boss;
    // Spawn 2 Tactical Seal Crystals in Boss Chamber (destroy to stun Boss 2.5s & drop HP!)
    const crHp = Math.max(30, Math.round(44 * Math.sqrt(this.stage.diffScale || 1)));
    this.bossCrystals = [
      { x: room.cx, y: room.cy - 155, hp: crHp, maxHp: crHp, radius: 22, flash: 0 },
      { x: room.cx, y: room.cy + 155, hp: crHp, maxHp: crHp, radius: 22, flash: 0 },
    ];
    this.bossCrystalTimer = 12.5;
    this.shake = 10;
    this.addFloatText(bx, by - 45, `⚠️ ${cfg.name}!`, '#ef4444', 18);
    this.cb.onBossUpdate(boss);
    this._syncHud();
  }

  _rollBossRelicDrop(bossX, bossY) {
    if (this._relicRolled) return;
    this._relicRolled = true;
    // Drop dihitung terpisah untuk tiap pemain: tidak dapat ya tidak dapat.
    for (const p of this.players) {
      const owned = p.ownedIds || [];
      let chosen = null;
      if (this.mode === 'story') {
        const milestone = RELICS.find((r) => r.dropChapter === this.stageIndex && !owned.includes(r.id));
        if (milestone && (!this.isCoop || Math.random() < 0.7)) {
          chosen = milestone;
        } else if (!milestone) {
          const eligible = RELICS.filter((r) => r.dropChapter <= this.stageIndex && !owned.includes(r.id));
          if (eligible.length > 0 && Math.random() < 0.22) {
            chosen = eligible[Math.floor(Math.random() * eligible.length)];
          }
        }
      } else {
        const unowned = RELICS.filter((r) => !owned.includes(r.id));
        if (unowned.length > 0 && Math.random() < 0.28) {
          chosen = unowned[Math.floor(Math.random() * unowned.length)];
        }
      }
      if (!chosen) continue;
      this.relicDrops[p.id] = chosen.id;
      p.ownedIds = [...owned, chosen.id];
      if (p === this.player) {
        this.droppedRelicId = chosen.id;
        if (!this.ownedRelics.includes(chosen.id)) this.ownedRelics.push(chosen.id);
        this.sound.hapticHeavy();
      }
      this._spawnBurst(bossX, bossY, '#fde047', 20);
      this.addFloatText(p.x, p.y - 56, `🏺 ${this.isCoop ? p.name + ': ' : ''}${chosen.icon} ${chosen.name}!`, '#fde047', 15);
    }
    this.sound.playLevelUp();
  }

  spawnPermanentWolf(owner = this.player, isAlpha = false) {
    const myWolves = this.allies.filter((a) => a.owner === owner && a.permanent);

    // Lv.3 Evolution promotes an existing wolf into Alpha Fenrir rather than flooding the arena!
    if (isAlpha && myWolves.length > 0) {
      const targetWolf = myWolves.find((w) => !w.isAlpha) || myWolves[0];
      targetWolf.isAlpha = true;
      targetWolf.radius = 17;
      targetWolf.scale = 3.5;
      targetWolf.speed = 220;
      targetWolf.dmgFactor = 0.46;
      targetWolf.maxHp = Math.round(owner.maxHp * 1.15);
      targetWolf.hp = targetWolf.maxHp;
      targetWolf.respawnTimer = 0;
      this.addFloatText(owner.x, owner.y - 30, '🌟 ALPHA FENRIR BEREVOLUSI!', '#fde047', 15);
      return;
    }

    // Strict cap: max 2 permanent wolves per hero; extra triggers reinforce existing wolves!
    if (myWolves.length >= 2) {
      owner.summonDmgMult += 0.12;
      for (const w of myWolves) {
        w.maxHp = Math.round(w.maxHp * 1.15);
        w.hp = w.maxHp;
        w.respawnTimer = 0;
      }
      this.addFloatText(owner.x, owner.y - 30, '🐺 KEKUATAN FENRIR +12%!', '#c084fc', 14);
      return;
    }

    const maxHp = Math.round(owner.maxHp * (isAlpha ? 1.15 : 0.75));
    this.allies.push({
      owner,
      kind: 'fenrir',
      sprite: 'fenrir',
      isAlpha,
      isHeavy: false,
      x: owner.x + (Math.random() - 0.5) * 44,
      y: owner.y + (Math.random() - 0.5) * 44,
      radius: isAlpha ? 17 : 14,
      scale: isAlpha ? 3.5 : 2.7,
      speed: isAlpha ? 220 : 198,
      dmgFactor: isAlpha ? 0.46 : 0.28,
      maxHp,
      hp: maxHp,
      respawnTimer: 0,
      hurtCd: 0,
      atkTimer: 0.3,
      permanent: true,
      life: 999999,
      flipX: false,
      animTime: 0,
    });
    this.addFloatText(owner.x, owner.y - 30, isAlpha ? '🌟 ALPHA FENRIR BANGKIT!' : '🐺 FENRIR BANGKIT!', '#c084fc', 15);
  }

  _spawnExtractedShadow(owner, shadowSprite, isHeavy = false) {
    // Cap temporary shadows per hero at 2 so summons support rather than solo-carry
    const myTemps = this.allies.filter((a) => a.owner === owner && !a.permanent);
    if (myTemps.length >= 2) {
      const idx = this.allies.indexOf(myTemps[0]);
      if (idx >= 0) this.allies.splice(idx, 1);
    }
    const maxHp = Math.round(owner.maxHp * (isHeavy ? 0.85 : 0.6));
    this.allies.push({
      owner,
      kind: 'extracted_shadow',
      sprite: shadowSprite,
      isAlpha: false,
      isHeavy,
      x: owner.x + (Math.random() - 0.5) * 34,
      y: owner.y + (Math.random() - 0.5) * 34,
      radius: isHeavy ? 17 : 14,
      scale: isHeavy ? 3.2 : 2.75,
      speed: isHeavy ? 172 : 198,
      dmgFactor: isHeavy ? 0.44 : 0.32,
      maxHp,
      hp: maxHp,
      respawnTimer: 0,
      hurtCd: 0,
      atkTimer: 0.35,
      permanent: false,
      life: 14,
      flipX: false,
      animTime: 0,
    });
  }

  _applyUpgradeToHero(p, upg) {
    const cur = p.upgradeStacks[upg.id] || 0;
    if (cur >= MAX_SKILL_STACK) return `${upg.icon} ${upg.title} MAX`;
    p.upgradeStacks[upg.id] = cur + 1;
    upg.apply(p, this);
    const stack = p.upgradeStacks[upg.id];
    if (stack === MAX_SKILL_STACK && upg.evolveTitle) {
      this.sound.playUlti();
      this._spawnBurst(p.x, p.y, '#fde047', 24);
      this.addFloatText(p.x, p.y - 46, `EVOLUSI: ${upg.evolveTitle}!`, '#fde047', 17);
      return upg.evolveTitle;
    }
    return `${upg.icon} ${upg.title} Lv.${stack}`;
  }

  applyUpgrade(upg, isAuto = false) {
    if (!this.player || !upg) return;
    this.activeUpgradeChoices = null;
    this.upgradeAutoTimer = 0;

    const label = this._applyUpgradeToHero(this.player, upg);
    this.pushBuffToast(label, 3.2);
    this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
    this.sound.playSkill();
    this.sound.hapticTap();

    if (isAuto) {
      this.addFloatText(this.player.x, this.player.y - 30, `⚡ AUTO: ${label}`, '#38bdf8', 14);
    }

    if (this.isNetClient) {
      this.cb.onSendUpgradeChoice?.(upg.id);
    }

    if (this.pendingLevelUps > 0 && this._getAvailableUpgrades(this.player).length > 0) {
      this._promptLevelUp();
    } else {
      this.pendingLevelUps = 0;
      this.cb.onHideUpgradeBar?.();
      this._syncHud();
    }
  }

  _promptLevelUp() {
    // 100% NON-BLOCKING: game never pauses or steals joystick control!
    this.upgrading = false;
    const pool = [...this._getAvailableUpgrades(this.player)];
    if (pool.length === 0) {
      this.pendingLevelUps = 0;
      this.activeUpgradeChoices = null;
      this.cb.onHideUpgradeBar?.();
      this._syncHud();
      return;
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.activeUpgradeChoices = pool.slice(0, 3);
    this.upgradeAutoTimer = 8.5;

    if (this.autoUpgrade) {
      this.pickSmartUpgrade();
      return;
    }
    this.cb.onLevelUpPrompt(this.player.level, this.activeUpgradeChoices, this.player.upgradeStacks);
  }

  gainXp(rawXp, who = this.player) {
    if (!who || rawXp <= 0) return;
    if (who.level >= MAX_RUN_LEVEL) {
      who.xp = who.xpToNext;
      return;
    }
    // XP per pemain (tidak dibagi rata). Pemain yang tertinggal dapat bonus kejar (maks 2x),
    // pemain yang unggul >=3 level dari rekan terendah dapat XP dikurangi agar level tetap seimbang.
    const lvls = this.players.map((p) => p.level);
    const maxLv = Math.max(...lvls);
    const minLv = Math.min(...lvls);
    let catchUp = 1 + Math.min(1.4, Math.max(0, maxLv - who.level) * 0.35);
    if (this.players.length > 1 && who.level - minLv >= 3) catchUp = 0.55;
    const amount = Math.max(1, Math.round(rawXp * who.xpMult * catchUp));
    who.xp += amount;

    let leveledCount = 0;
    while (who.xp >= who.xpToNext && who.level < MAX_RUN_LEVEL) {
      who.xp -= who.xpToNext;
      who.level += 1;
      who.xpToNext = calcXpRequired(who.level);
      leveledCount += 1;
    }
    if (who.level >= MAX_RUN_LEVEL) {
      who.xp = who.xpToNext;
    }

    if (leveledCount > 0) {
      who.maxHp += 10 * leveledCount;
      who.hp = Math.min(who.maxHp, who.hp + Math.round(who.maxHp * 0.18));
      who.baseAtkBonus += 2 * leveledCount;
      who.invulnTimer = Math.max(who.invulnTimer, 0.55);
      this.sound.playLevelUp?.();
      const maxTag = who.level >= MAX_RUN_LEVEL ? ' (MAX!)' : '';
      this.addFloatText(who.x, who.y - 36, `${this.isCoop ? who.name + ' ' : ''}LEVEL UP! LV. ${who.level}${maxTag}`, '#fde047', 17);
      this._spawnBurst(who.x, who.y, '#c084fc', 18);
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(who.x, who.y, e.x, e.y) < 125) {
          const a = Math.atan2(e.y - who.y, e.x - who.x);
          e.vx += Math.cos(a) * 180;
          e.vy += Math.sin(a) * 180;
        }
      }
      // Pilihan upgrade hanya untuk pemain lokal; dibatasi MAX_SKILL_SLOTS (5) x MAX_SKILL_STACK (3)
      if (who === this.player && this._getAvailableUpgrades(this.player).length > 0) {
        this.pendingLevelUps += leveledCount;
        if (!this.activeUpgradeChoices) this._promptLevelUp();
      }
    }
    this._syncHud();
  }

  _loop(ts) {
    if (!this.running) return;
    const rawDt = (ts - this.lastFrameTs) / 1000;
    this.lastFrameTs = ts;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.001, 0.05);

    if (this.isNetClient) {
      this._updateNetClient(dt);
    } else if (!this.paused && !this.inCutscene) {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= dt;
      } else {
        this._update(dt);
      }
    }
    this._render();

    requestAnimationFrame((nextTs) => this._loop(nextTs));
  }

  _updateNetClient(dt) {
    this.time += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);
    if (this.timeStopTimer > 0) this.timeStopTimer = Math.max(0, this.timeStopTimer - dt);
    this._updateEffects(dt);
    this._tickUpgradeTimer(dt);
    this._updateMerchants();

    this.netInputTimer -= dt;
    if (this.netInputTimer <= 0) {
      this.netInputTimer = 0.04;
      const mv = this.input.getMoveVector();
      this.cb.onSendNetInput?.({
        mx: Number(mv.x.toFixed(2)),
        my: Number(mv.y.toFixed(2)),
        atk: this.input.isAttacking(),
        dash: this.input.consumeAction('dash'),
        skill: this.input.consumeAction('skill'),
        ulti: this.input.consumeAction('ulti'),
      });
    }

    for (const p of this.players) p.animTime += dt;
    if (this.timeStopTimer <= 0) {
      for (const e of this.enemies) e.animTime += dt;
    }
    for (const a of this.allies) a.animTime += dt;

    if (this.player) {
      const localRoom = this._findRoomContaining(this.player.x, this.player.y, 0);
      if (localRoom) {
        this.currentRoomId = localRoom.id;
        this._discoverAdjacentRooms(localRoom.id);
      }
      this.camera.x += (this.player.x - this.camera.x) * Math.min(1, dt * 12);
      this.camera.y += (this.player.y - this.camera.y) * Math.min(1, dt * 12);
    }
    this._syncHud();
  }

  _tickUpgradeTimer(dt) {
    if (!this.activeUpgradeChoices) return;
    if (this.input.keys.has('Digit1')) {
      this.input.keys.delete('Digit1');
      this.applyUpgrade(this.activeUpgradeChoices[0]);
      return;
    }
    if (this.input.keys.has('Digit2') && this.activeUpgradeChoices[1]) {
      this.input.keys.delete('Digit2');
      this.applyUpgrade(this.activeUpgradeChoices[1]);
      return;
    }
    if (this.input.keys.has('Digit3') && this.activeUpgradeChoices[2]) {
      this.input.keys.delete('Digit3');
      this.applyUpgrade(this.activeUpgradeChoices[2]);
      return;
    }

    this.upgradeAutoTimer -= dt;
    this.cb.onUpgradeTimerTick?.(Math.max(1, Math.ceil(this.upgradeAutoTimer)));
    if (this.upgradeAutoTimer <= 0) {
      this.pickSmartUpgrade(true);
    }
  }

  applyWorldSnapshot(snap) {
    if (!this.isNetClient || !snap) return;
    if (snap.fl && snap.fl !== this.dungeonFloor) {
      this._setupDungeonFloor(snap.fl);
    }
    this.phase = snap.phase || 'DUNGEON';
    this.lockedRoomId = snap.lr ?? -1;
    this.timeStopTimer = snap.ts || 0;
    if (Array.isArray(snap.rs) && snap.rs.length === this.rooms.length) {
      const stateMap = ['UNVISITED', 'LOCKED', 'CLEARED'];
      snap.rs.forEach((code, idx) => {
        this.rooms[idx].state = stateMap[code] || 'UNVISITED';
        if (code > 0) this._discoverAdjacentRooms(idx);
      });
    }
    this.floorPortal = snap.fp || null;
    this.waveIndex = snap.waveIndex;
    this.kills = snap.kills;
    this.shardsEarned = snap.shardsEarned;
    this.elitesHunted = snap.eh || 0;
    this.elitesToHunt = snap.et || 0;

    if (Array.isArray(snap.players)) {
      for (const sp of snap.players) {
        let lp = this.players.find((x) => x.id === sp.id);
        if (!lp) {
          lp = this._createHeroEntity(sp.id, sp.name, sp.heroId, null, sp.level, 0);
          this.players.push(lp);
        }
        const prevLv = lp.level;
        lp.x += (sp.x - lp.x) * 0.6;
        lp.y += (sp.y - lp.y) * 0.6;
        if (Math.hypot(sp.x - lp.x, sp.y - lp.y) > 90) {
          lp.x = sp.x;
          lp.y = sp.y;
        }
        lp.flipX = sp.flipX;
        lp.hp = sp.hp;
        lp.maxHp = sp.maxHp;
        lp.downed = sp.downed;
        lp.reviveProgress = sp.reviveProgress || 0;
        lp.xp = sp.xp;
        lp.xpToNext = sp.xpToNext;
        lp.level = sp.level;
        lp.fever = sp.fever || 0;
        lp.overdriveTimer = sp.od || 0;
        lp.comboCount = sp.cb || 0;
        lp.orbitBlades = sp.orbitBlades || 0;
        lp.orbitAngle = sp.orbitAngle || 0;
        lp.dashCdTimer = sp.dashCd || 0;
        lp.skillCdTimer = sp.skillCd || 0;
        lp.ultiCdTimer = sp.ultiCd || 0;
        lp.shards = sp.sh || 0;
        lp.hue = sp.hue || 0;
        lp.slot = sp.slot || 0;
        lp.coins = sp.co || 0;
        if (Array.isArray(sp.gb)) {
          lp.shopBuys = {
            heal: sp.gb[0] || 0,
            maxhp: sp.gb[1] || 0,
            atk: sp.gb[2] || 0,
            spd: sp.gb[3] || 0,
          };
        }

        if (lp.id === this.selfPlayerId && sp.level > prevLv && this._getAvailableUpgrades(lp).length > 0) {
          this.pendingLevelUps += (sp.level - prevLv);
          this.sound.playLevelUp();
          if (!this.activeUpgradeChoices) this._promptLevelUp();
        }
      }
      this.player = this.players.find((x) => x.id === this.selfPlayerId) || this.players[0];
      this._emitLocalHeroGear();
    }
    if (Array.isArray(snap.mc)) {
      this.merchants = snap.mc.map((m) => ({ x: m[0], y: m[1], radius: 48 }));
    }

    this.enemies = (snap.enemies || []).map((se) => ({
      isBoss: se.b,
      isElite: se.el,
      affix: se.af || null,
      enraged: se.en,
      sprite: se.s,
      name: se.n || '',
      portrait: se.pt || '',
      x: se.x,
      y: se.y,
      radius: se.r,
      scale: se.sc,
      hp: se.hp,
      maxHp: se.mhp,
      flipX: se.fx,
      hurtFlash: se.hf ? 0.08 : 0,
      stunTimer: se.st || 0,
      exhaustTimer: se.ex || 0,
      windupTimer: se.wu || 0,
      windupMax: 0.68,
      windupAngle: se.wa || 0,
      animTime: this.time,
    }));

    const bossNow = this.enemies.find((e) => e.isBoss) || null;
    this.activeBoss = bossNow;
    this.cb.onBossUpdate(bossNow);

    this.allies = (snap.allies || []).map((sa) => ({
      sprite: sa.s,
      x: sa.x,
      y: sa.y,
      scale: sa.sc,
      flipX: sa.fx,
      isAlpha: sa.al,
      respawnTimer: sa.rp ? 1 : 0,
      hp: sa.hp ?? 1,
      maxHp: sa.mhp ?? 1,
      animTime: this.time,
    }));
    this.projectiles = (snap.proj || []).map((pr) => ({
      x: pr.x, y: pr.y, radius: pr.r, color: pr.c, ang: pr.a, shape: pr.w,
    }));
    this.enemyProjectiles = (snap.eproj || []).map((ep) => ({
      x: ep.x, y: ep.y, radius: ep.r, color: ep.c,
    }));
    this.pickups = snap.pickups || [];
    this.crates = snap.crates || [];
    this.barrels = snap.barrels || [];
    this.bossCrystals = (snap.bc || []).map((c) => ({ x: c[0], y: c[1], hp: c[2], maxHp: c[3], radius: 22, flash: 0 }));
    this.shadowSouls = snap.souls || [];
    this.shrine = snap.shrine || null;
    this.soulCore = snap.core ? { ...snap.core, radius: 30 } : null;
    this.telegraphs = (snap.tgs || []).map((t) => ({
      friendly: t.f, x: t.x, y: t.y, radius: t.r, timer: t.tm, maxTimer: t.mt, color: t.c,
    }));
    this.slashes = (snap.sl || []).map((s) => ({
      x: s.x, y: s.y, angle: s.a, arcHalf: s.ah, radius: s.r, color: s.c, life: 0.1, maxLife: 0.15,
    }));
    this.pings = snap.pg || [];
    this.swings = (snap.sw || []).map((s) => ({
      x: s.x,
      y: s.y,
      angle: s.a,
      arcHalf: s.ah,
      range: s.r,
      weapon: s.w,
      finisher: !!s.f,
      dirSign: s.d || 1,
      life: s.l * 0.2,
      maxLife: 0.2,
    }));
    if (Array.isArray(snap.tr) && this.traps.length === snap.tr.length) {
      const trStates = ['SAFE', 'WARN', 'ACTIVE'];
      snap.tr.forEach((code, idx) => {
        this.traps[idx].state = trStates[code] || 'SAFE';
      });
    }
    if (Array.isArray(snap.gates) && this.gateRows.length === snap.gates.length) {
      snap.gates.forEach((g, idx) => {
        this.gateRows[idx].triggered = g.t;
        this.gateRows[idx].left.val = g.lv;
        this.gateRows[idx].right.val = g.rv;
      });
    }
    this._updateMerchants();
  }

  _buildWorldSnapshot() {
    const stateCode = { UNVISITED: 0, LOCKED: 1, CLEARED: 2 };
    return {
      phase: this.phase,
      fl: this.dungeonFloor,
      lr: this.lockedRoomId,
      ts: Number(this.timeStopTimer.toFixed(2)),
      rs: this.rooms.map((r) => stateCode[r.state] ?? 0),
      fp: this.floorPortal,
      waveIndex: this.waveIndex,
      kills: this.kills,
      shardsEarned: this.shardsEarned,
      eh: this.elitesHunted,
      et: this.elitesToHunt,
      core: this.soulCore ? { x: this.soulCore.x, y: this.soulCore.y, hp: Math.round(this.soulCore.hp), maxHp: this.soulCore.maxHp, timer: Number(this.soulCore.timer.toFixed(1)) } : null,
      shrine: (this.shrine && !this.shrine.used) ? { x: this.shrine.x, y: this.shrine.y, radius: this.shrine.radius, charge: Number(this.shrine.charge.toFixed(2)), used: false } : null,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        heroId: p.cfg.id,
        x: Math.round(p.x),
        y: Math.round(p.y),
        flipX: p.flipX,
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        downed: p.downed,
        reviveProgress: Number(p.reviveProgress.toFixed(2)),
        level: p.level,
        xp: p.xp,
        xpToNext: p.xpToNext,
        fever: Math.round(p.fever),
        od: Number(p.overdriveTimer.toFixed(1)),
        cb: p.comboCount,
        orbitBlades: p.orbitBlades,
        orbitAngle: Number(p.orbitAngle.toFixed(2)),
        dashCd: Number(p.dashCdTimer.toFixed(1)),
        skillCd: Number(p.skillCdTimer.toFixed(1)),
        ultiCd: Number(p.ultiCdTimer.toFixed(1)),
        sh: p.shards,
        hue: p.hue,
        slot: p.slot,
        co: p.coins || 0,
        gb: [p.shopBuys?.heal || 0, p.shopBuys?.maxhp || 0, p.shopBuys?.atk || 0, p.shopBuys?.spd || 0],
      })),
      mc: this.merchants.map((m) => [Math.round(m.x), Math.round(m.y)]),
      enemies: this.enemies.map((e) => ({
        b: e.isBoss,
        el: e.isElite,
        af: e.affix || undefined,
        en: e.enraged,
        s: e.sprite,
        n: e.isBoss ? e.name : undefined,
        pt: e.isBoss ? e.portrait : undefined,
        x: Math.round(e.x),
        y: Math.round(e.y),
        r: e.radius,
        sc: e.scale,
        hp: Math.round(e.hp),
        mhp: e.maxHp,
        fx: e.flipX,
        hf: e.hurtFlash > 0,
        st: e.isBoss && e.stunTimer > 0 ? Number(e.stunTimer.toFixed(1)) : undefined,
        ex: e.isBoss && e.exhaustTimer > 0 ? Number(e.exhaustTimer.toFixed(1)) : undefined,
        wu: e.isBoss && e.windupTimer > 0 ? Number(e.windupTimer.toFixed(2)) : undefined,
        wa: e.isBoss && e.windupTimer > 0 ? Number(e.windupAngle.toFixed(2)) : undefined,
      })),
      allies: this.allies.map((a) => ({
        s: a.sprite,
        x: Math.round(a.x),
        y: Math.round(a.y),
        sc: a.scale,
        fx: a.flipX,
        al: a.isAlpha,
        rp: (a.respawnTimer || 0) > 0 ? 1 : undefined,
        hp: Math.round(a.hp ?? 1),
        mhp: Math.round(a.maxHp ?? 1),
      })),
      proj: this.projectiles.slice(0, 35).map((pr) => ({
        x: Math.round(pr.x),
        y: Math.round(pr.y),
        r: pr.radius,
        c: pr.color,
        a: Number(Math.atan2(pr.vy || 0, pr.vx || 1).toFixed(2)),
        w: this._projShape(pr),
      })),
      eproj: this.enemyProjectiles.slice(0, 35).map((ep) => ({
        x: Math.round(ep.x), y: Math.round(ep.y), r: ep.radius, c: ep.color,
      })),
      pickups: this.pickups.slice(0, 40).map((pk) => ({
        kind: pk.kind, x: Math.round(pk.x), y: Math.round(pk.y),
      })),
      crates: this.crates.map((c) => ({ x: c.x, y: c.y, hp: c.hp })),
      barrels: this.barrels.map((b) => ({ x: Math.round(b.x), y: Math.round(b.y) })),
      bc: this.bossCrystals.map((c) => [Math.round(c.x), Math.round(c.y), Math.round(c.hp), Math.round(c.maxHp)]),
      tgs: this.telegraphs.slice(0, 12).map((t) => ({
        f: !!t.friendly, x: Math.round(t.x), y: Math.round(t.y), r: t.radius, tm: Number(t.timer.toFixed(2)), mt: t.maxTimer, c: t.color,
      })),
      sl: this.slashes.slice(0, 10).map((s) => ({
        x: Math.round(s.x), y: Math.round(s.y), a: Number(s.angle.toFixed(2)), ah: Number(s.arcHalf.toFixed(2)), r: s.radius, c: s.color,
      })),
      sw: this.swings.slice(0, 8).map((s) => ({
        x: Math.round(s.owner ? s.owner.x : s.x),
        y: Math.round(s.owner ? s.owner.y : s.y),
        a: Number(s.angle.toFixed(2)),
        ah: Number(s.arcHalf.toFixed(2)),
        r: s.range,
        w: s.weapon,
        f: s.finisher ? 1 : 0,
        d: s.dirSign || 1,
        l: Number(clamp(s.life / s.maxLife, 0, 1).toFixed(2)),
      })),
      souls: this.shadowSouls.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), life: Number(s.life.toFixed(1)) })),
      pg: this.pings.map((g) => ({ x: Math.round(g.x), y: Math.round(g.y), name: g.name, text: g.text, color: g.color, life: Number(g.life.toFixed(1)) })),
      tr: this.traps.map((t) => (t.state === 'ACTIVE' ? 2 : t.state === 'WARN' ? 1 : 0)),
      gates: this.gateRows.map((r) => ({ t: r.triggered, lv: r.left.val, rv: r.right.val })),
    };
  }

  _update(dt) {
    this.time += dt;
    if (!this.player) return;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);
    if (this.timeStopTimer > 0) this.timeStopTimer = Math.max(0, this.timeStopTimer - dt);

    this._tickUpgradeTimer(dt);

    for (const p of this.players) {
      this._updateSingleHero(p, dt);
    }

    // Co-op Teammate Revive Check
    if (this.players.length > 1) {
      for (const downedP of this.players) {
        if (!downedP.downed) continue;
        let reviverNear = false;
        for (const savior of this.players) {
          if (savior !== downedP && !savior.downed && savior.hp > 0) {
            if (dist(downedP.x, downedP.y, savior.x, savior.y) <= 64) {
              reviverNear = true;
              break;
            }
          }
        }
        if (reviverNear) {
          downedP.reviveProgress += dt * 0.55;
          if (downedP.reviveProgress >= 1.0) {
            downedP.downed = false;
            downedP.reviveProgress = 0;
            downedP.hp = Math.round(downedP.maxHp * 0.55);
            downedP.invulnTimer = 1.5;
            this.sound.playLevelUp();
            this.addFloatText(downedP.x, downedP.y - 30, `✨ ${downedP.name} BANGKIT!`, '#4ade80', 15);
            this._spawnBurst(downedP.x, downedP.y, '#4ade80', 18);
          }
        } else {
          downedP.reviveProgress = Math.max(0, downedP.reviveProgress - dt * 0.2);
        }
      }

      // Auto-pull straggling teammate if > 1680px behind lead player (never pull while shopping in Treasure Room!)
      if (this.lockedRoomId === -1) {
        const lead = this.players.find((x) => !x.downed) || this.players[0];
        if (lead) {
          this.players.forEach((p, idx) => {
            const inTreasure = this._findRoomContaining(p.x, p.y, 0)?.kind === 'TREASURE';
            if (p !== lead && !inTreasure && dist(p.x, p.y, lead.x, lead.y) > 1680) {
              const a = (idx / Math.max(1, this.players.length)) * Math.PI * 2;
              p.x = lead.x + Math.cos(a) * 44;
              p.y = lead.y + Math.sin(a) * 44;
              this._clampEntityToDungeon(p, 5);
              p.invulnTimer = Math.max(p.invulnTimer, 0.9);
              this.addFloatText(p.x, p.y - 30, `⚡ ${p.name} MERAPAT!`, '#38bdf8', 13);
            }
          });
        }
      }
    }

    this._updateCorridorGates(dt);
    this._updateDungeonBiomeAndProps(dt);
    this._updateMerchants();
    this._updateAllies(dt);
    this._updateProjectiles(dt);
    this._updateEnemies(dt);
    this._updateTelegraphs(dt);
    this._updatePickups(dt);
    this._updateShadowSouls(dt);
    this._updateEffects(dt);
    this._checkDungeonRoomTransitions(dt);
    if (!this.running) return;

    if (this.isCoop && !this.isNetClient) {
      this.netSnapTimer -= dt;
      if (this.netSnapTimer <= 0) {
        this.netSnapTimer = 0.045;
        this.cb.onBroadcastSnapshot?.(this._buildWorldSnapshot());
      }
    }

    const camTarget = this.player;
    this.camera.x += (camTarget.x - this.camera.x) * Math.min(1, dt * 10);
    this.camera.y += (camTarget.y - this.camera.y) * Math.min(1, dt * 10);

    this._syncHud();
  }

  _updateDungeonBiomeAndProps(dt) {
    // Respawn barrels inside active locked room so explosive tactics keep flowing!
    if (this.lockedRoomId >= 0 && this.barrels.length < 4) {
      this.barrelRespawnTimer -= dt;
      if (this.barrelRespawnTimer <= 0) {
        const lr = this.rooms[this.lockedRoomId];
        this.barrelRespawnTimer = this.missionType === 'FRENZY' ? 5.0 : 9.5;
        if (lr) {
          this.barrels.push({
            x: lr.cx + (Math.random() - 0.5) * (lr.w - 180),
            y: lr.cy + (Math.random() - 0.5) * (lr.h - 180),
            hp: 18,
            radius: 16,
            flash: 0,
          });
        }
      }
    }
    for (const b of this.barrels) {
      if (b.flash > 0) b.flash -= dt;
    }
    for (const cr of this.bossCrystals) {
      if (cr.flash > 0) cr.flash -= dt;
    }
    // Respawn Boss Seal Crystal periodically while Boss is active so tactical stun mechanic stays available!
    if (this.activeBoss && this.activeBoss.hp > 0 && this.lockedRoomId >= 0) {
      if (this.bossCrystals.length < 2) {
        this.bossCrystalTimer -= dt;
        if (this.bossCrystalTimer <= 0) {
          this.bossCrystalTimer = 13.0;
          const br = this.rooms[this.lockedRoomId];
          if (br && br.kind === 'BOSS') {
            const spots = [
              [br.cx, br.cy - 155],
              [br.cx, br.cy + 155],
              [br.cx - 150, br.cy + 145],
              [br.cx + 150, br.cy + 145],
            ];
            const free = spots.find(([sx, sy]) => !this.bossCrystals.some((c) => dist(c.x, c.y, sx, sy) < 40));
            if (free) {
              const crHp = Math.max(30, Math.round(44 * Math.sqrt(this.stage.diffScale || 1)));
              this.bossCrystals.push({ x: free[0], y: free[1], hp: crHp, maxHp: crHp, radius: 22, flash: 0 });
              this._spawnBurst(free[0], free[1], '#38bdf8', 12);
              this.addFloatText(free[0], free[1] - 28, '💎 SEGEL STUN MUNCUL!', '#38bdf8', 13);
            }
          }
        }
      }
    } else if (this.bossCrystals.length > 0 && !this.activeBoss) {
      this.bossCrystals = [];
    }
    for (let i = this.prisms.length - 1; i >= 0; i--) {
      const pr = this.prisms[i];
      if (pr.cd > 0) pr.cd -= dt;
      if (pr.tempLife !== undefined) {
        pr.tempLife -= dt;
        if (pr.tempLife <= 0) this.prisms.splice(i, 1);
      }
    }

    // Blood Pact Shrine check (in Room 2 Treasure Wing!)
    if (this.shrine && !this.shrine.used) {
      let heroInside = null;
      for (const p of this.players) {
        if (!p.downed && dist(p.x, p.y, this.shrine.x, this.shrine.y) <= this.shrine.radius) {
          heroInside = p;
          break;
        }
      }
      if (heroInside) {
        this.shrine.charge += dt * 0.7;
        if (this.shrine.charge >= 1.0) {
          this.shrine.used = true;
          const cost = Math.floor(heroInside.hp * 0.15);
          heroInside.hp = Math.max(15, heroInside.hp - cost);
          this._addShards(heroInside, 12);
          const avail = this._getAvailableUpgrades(heroInside);
          let lbl = '⚔️ BERKAH DARAH +15% ATK';
          if (avail.length > 0) {
            const bonusUpg = avail[Math.floor(Math.random() * avail.length)];
            lbl = this._applyUpgradeToHero(heroInside, bonusUpg);
          } else {
            heroInside.atkMult += 0.15;
            heroInside.hp = Math.min(heroInside.maxHp, heroInside.hp + 35);
          }
          if (heroInside === this.player) {
            this.pushBuffToast(lbl, 3.2);
          }
          this.sound.playUlti();
          this._spawnBurst(this.shrine.x, this.shrine.y, '#ef4444', 24);
          this.addFloatText(this.shrine.x, this.shrine.y - 30, `⛩️ KONTRAK DARAH: ${lbl} +◆12!`, '#fde047', 15);
        }
      } else {
        this.shrine.charge = Math.max(0, this.shrine.charge - dt * 0.3);
      }
    }

    // Floor Rune Spike Traps (SAFE -> WARN -> ACTIVE!)
    if (this.timeStopTimer <= 0) {
      for (const tr of this.traps) {
        tr.timer = (tr.timer + dt) % 3.6;
        if (tr.hitCd > 0) tr.hitCd -= dt;
        tr.state = tr.timer < 2.0 ? 'SAFE' : tr.timer < 2.85 ? 'WARN' : 'ACTIVE';
        if (tr.state === 'ACTIVE') {
          const pDmg = Math.max(10, Math.round(16 * Math.sqrt(this.stage.diffScale || 1) * Math.sqrt(this._floorDiffMult())));
          for (const p of this.players) {
            if (!p.downed && dist(p.x, p.y, tr.x, tr.y) <= tr.radius + p.radius * 0.45) {
              this._damagePlayer(p, pDmg);
            }
          }
          if (tr.hitCd <= 0) {
            let hitAnyEnemy = false;
            const eDmg = Math.round(68 * (this.stage.diffScale || 1) * this._floorDiffMult());
            for (const e of this.enemies) {
              if (e.hp > 0 && !e.isBoss && dist(e.x, e.y, tr.x, tr.y) <= tr.radius + e.radius * 0.5) {
                this._damageEnemy(e, eDmg, false, 0, 0, this.player, true);
                hitAnyEnemy = true;
              }
            }
            if (hitAnyEnemy) tr.hitCd = 0.45;
          }
        }
      }
    }

    // Biome Hazards
    for (const hz of this.hazards) {
      if (hz.kind === 'poison') {
        for (const e of this.enemies) {
          if (dist(e.x, e.y, hz.x, hz.y) <= hz.radius) {
            e.slowTimer = Math.max(e.slowTimer, 0.4);
          }
        }
      } else if (hz.kind === 'haste') {
        for (const p of this.players) {
          if (!p.downed && dist(p.x, p.y, hz.x, hz.y) <= hz.radius) {
            if (p.hasteTimer <= 0.2) {
              this.addFloatText(p.x, p.y - 24, '⚡ CHRONO HASTE!', '#fde047', 13);
            }
            p.hasteTimer = 3.8;
          }
        }
      }
    }

    // Season 4 Biome: Meteor War Strikes inside active combat rooms
    if (this.biome === 'meteor' && this.lockedRoomId >= 0 && this.timeStopTimer <= 0) {
      const lr = this.rooms[this.lockedRoomId];
      this.meteorTimer -= dt;
      if (this.meteorTimer <= 0 && lr) {
        this.meteorTimer = 4.2;
        const mx = clamp(this.player.x + (Math.random() - 0.5) * 300, lr.x1 + 75, lr.x2 - 75);
        const my = clamp(this.player.y + (Math.random() - 0.5) * 300, lr.y1 + 75, lr.y2 - 75);
        this.telegraphs.push({
          friendly: false,
          damagesEnemiesToo: true,
          x: mx,
          y: my,
          radius: 82,
          timer: 1.05,
          maxTimer: 1.05,
          dmg: Math.round(22 * Math.sqrt(this.stage.diffScale || 1)),
          enemyDmg: Math.round(160 * (this.stage.diffScale || 1)),
          color: '#f97316',
        });
      }
    }
  }

  // ================= TOKO PEDAGANG LABIRIN (KOIN & GEAR PERMANEN KARAKTER) =================

  _coinValue(base) {
    const mult = 1 + this.stageIndex * 0.015 + (this.dungeonFloor - 1) * 0.08;
    return Math.max(1, Math.round(base * mult));
  }

  _shopInfoForHero(p = this.player) {
    if (!p || p.downed || !this.merchants.length) return null;
    const near = this.merchants.find((m) => dist(p.x, p.y, m.x, m.y) <= (m.radius || 46) + 46);
    if (!near) return null;
    const items = RUN_SHOP.map((it) => {
      const bought = p.shopBuys?.[it.id] || 0;
      const price = it.base + bought * it.step;
      const maxed = bought >= it.max;
      const hpFull = it.id === 'heal' && p.hp >= p.maxHp;
      return {
        id: it.id,
        icon: it.icon,
        label: it.label,
        sub: it.sub,
        persistent: !!it.persistent,
        bought,
        max: it.max,
        price,
        maxed,
        hpFull,
        affordable: !maxed && !hpFull && (p.coins || 0) >= price,
      };
    });
    return {
      heroId: p.cfg.id,
      heroName: p.cfg.name,
      coins: p.coins || 0,
      hp: Math.ceil(p.hp),
      maxHp: p.maxHp,
      items,
    };
  }

  _updateMerchants() {
    if (!this.cb.onShopNear) return;
    const info = this.lockedRoomId === -1 ? this._shopInfoForHero(this.player) : null;
    const sig = info ? JSON.stringify(info) : '';
    if (sig !== this._shopSig) {
      this._shopSig = sig;
      this.cb.onShopNear(info);
    }
  }

  _executeShopPurchase(p, id) {
    if (!p || p.downed || this.lockedRoomId !== -1) return false;
    const info = this._shopInfoForHero(p);
    if (!info) return false;
    const it = info.items.find((i) => i.id === id);
    if (!it || it.maxed) return false;
    if ((p.coins || 0) < it.price) {
      if (p === this.player) this.addFloatText(p.x, p.y - 34, '🪙 Koin belum cukup!', '#f87171', 13);
      return false;
    }
    if (id === 'heal' && p.hp >= p.maxHp) {
      if (p === this.player) this.addFloatText(p.x, p.y - 34, '❤️ Darah sudah penuh!', '#94a3b8', 13);
      return false;
    }
    p.coins -= it.price;
    p.shopBuys[id] = (p.shopBuys[id] || 0) + 1;
    if (id === 'heal') {
      const amt = Math.round(p.maxHp * 0.5);
      p.hp = Math.min(p.maxHp, p.hp + amt);
      this.addFloatText(p.x, p.y - 34, `🩸 +${amt} HP!`, '#4ade80', 15);
    } else if (id === 'maxhp') {
      p.maxHp += 22;
      p.hp += 22;
      this.addFloatText(p.x, p.y - 34, `🛡️ ${p.cfg.name}: MAX HP +22 (Tersimpan!)`, '#4ade80', 14);
    } else if (id === 'atk') {
      p.atkMult += 0.08;
      this.addFloatText(p.x, p.y - 34, `⚔️ ${p.cfg.name}: ATK +8% (Tersimpan!)`, '#fde047', 14);
    } else if (id === 'spd') {
      p.atkSpeedMult += 0.06;
      p.speedMult += 0.05;
      this.addFloatText(p.x, p.y - 34, `⚡ ${p.cfg.name}: SPD +6% (Tersimpan!)`, '#38bdf8', 14);
    }
    if (p === this.player) {
      this.sound.playGem?.();
      this.sound.hapticTap?.();
      this._emitLocalHeroGear();
    }
    this._spawnBurst(p.x, p.y, '#fde047', 12);
    this._shopSig = '';
    this._syncHud();
    return true;
  }

  buyShopItem(id) {
    if (!this.running || !this.player) return false;
    if (this.isNetClient) {
      const info = this._shopInfoForHero(this.player);
      const it = info?.items.find((i) => i.id === id);
      if (!it || it.maxed) return false;
      if ((this.player.coins || 0) < it.price) {
        this.addFloatText(this.player.x, this.player.y - 34, '🪙 Koin belum cukup!', '#f87171', 13);
        return false;
      }
      if (id === 'heal' && this.player.hp >= this.player.maxHp) {
        this.addFloatText(this.player.x, this.player.y - 34, '❤️ Darah sudah penuh!', '#94a3b8', 13);
        return false;
      }
      this.sound.playGem?.();
      this.sound.hapticTap?.();
      this.cb.onSendShopBuy?.(id);
      return true;
    }
    return this._executeShopPurchase(this.player, id);
  }

  receiveRemoteShopBuy(peerId, itemId) {
    if (!this.isCoop || this.isNetClient) return;
    const p = this.players.find((x) => x.id === peerId);
    if (p && itemId) {
      this._executeShopPurchase(p, itemId);
    }
  }

  _updateShadowSouls(dt) {
    for (let i = this.shadowSouls.length - 1; i >= 0; i--) {
      const s = this.shadowSouls[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shadowSouls.splice(i, 1);
        continue;
      }
      for (const p of this.players) {
        if (!p.downed && dist(p.x, p.y, s.x, s.y) <= 54) {
          this.sound.playUlti();
          this._spawnBurst(s.x, s.y, '#c084fc', 22);
          this._spawnExtractedShadow(p, s.shadowSprite, s.isHeavy);
          this.addFloatText(s.x, s.y - 30, `◐ BANGKIT! [BAYANGAN ${s.label}]`, '#c084fc', 16);
          this.shadowSouls.splice(i, 1);
          break;
        }
      }
    }
  }

  _detonateBarrel(barrel) {
    if (barrel.hp <= 0) return;
    barrel.hp = 0;
    this.shake = 11;
    this.sound.playUlti();
    this._spawnBurst(barrel.x, barrel.y, '#f97316', 26);
    this.slashes.push({
      x: barrel.x, y: barrel.y, angle: 0, arcHalf: Math.PI, radius: 130,
      color: '#f97316', life: 0.25, maxLife: 0.25,
    });
    this.addFloatText(barrel.x, barrel.y - 24, '💥 DUAR!!', '#fde047', 17);

    const blastDmg = Math.round(145 * (this.stage.diffScale || 1) * this._floorDiffMult());
    for (const e of this.enemies) {
      if (e.hp > 0 && dist(barrel.x, barrel.y, e.x, e.y) <= 135 + e.radius) {
        const a = Math.atan2(e.y - barrel.y, e.x - barrel.x);
        this._damageEnemy(e, blastDmg, true, Math.cos(a) * 280, Math.sin(a) * 280, this.player);
        if (e.isBoss && e.hp > 0) {
          this._stunBoss(e, 2.0, '💥 TONG MELEDAK! BOS PUSING 2d!', false);
        }
      }
    }
    for (const cr of [...this.bossCrystals]) {
      if (cr.hp > 0 && dist(barrel.x, barrel.y, cr.x, cr.y) <= 135 + cr.radius) {
        this._damageBossCrystal(cr, blastDmg);
      }
    }
    this.barrels = this.barrels.filter((b) => b.hp > 0);
    for (const other of [...this.barrels]) {
      if (other.hp > 0 && dist(barrel.x, barrel.y, other.x, other.y) <= 130) {
        this._detonateBarrel(other);
      }
    }
  }

  _updateSingleHero(p, dt) {
    p.animTime += dt;
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.hurtFlash > 0) p.hurtFlash -= dt;
    if (p.attackTimer > 0) p.attackTimer -= dt;
    if (p.dashCdTimer > 0) p.dashCdTimer -= dt;
    if (p.skillCdTimer > 0) p.skillCdTimer -= dt;
    if (p.ultiCdTimer > 0) p.ultiCdTimer -= dt;
    if (p.overdriveTimer > 0) p.overdriveTimer -= dt;
    if (p.hasteTimer > 0) p.hasteTimer -= dt;
    if (p.combatActiveTimer > 0) p.combatActiveTimer -= dt;
    if (p.comboWindow > 0) {
      p.comboWindow -= dt;
      if (p.comboWindow <= 0) p.comboStep = 0;
    }
    if (p.comboDecay > 0) {
      p.comboDecay -= dt;
      if (p.comboDecay <= 0) p.comboCount = 0;
    }

    if (p.downed) return;

    if (p.hp > 0 && p.hp < p.maxHp && p.hpRegen > 0) {
      p.hp = Math.min(p.maxHp, p.hp + p.hpRegen * dt);
    }

    const isLocal = p === this.player;
    let mv, wantDash, wantSkill, wantUlti, wantAtk;
    if (isLocal) {
      mv = this.input.getMoveVector();
      wantDash = this.input.consumeAction('dash');
      wantSkill = this.input.consumeAction('skill');
      wantUlti = this.input.consumeAction('ulti');
      wantAtk = this.input.isAttacking();
    } else {
      mv = { x: p.remoteInput.mx, y: p.remoteInput.my };
      wantDash = p.remoteInput.dash; p.remoteInput.dash = false;
      wantSkill = p.remoteInput.skill; p.remoteInput.skill = false;
      wantUlti = p.remoteInput.ulti; p.remoteInput.ulti = false;
      wantAtk = p.remoteInput.atk;
    }

    const hasteBoost = p.hasteTimer > 0 ? 1.28 : 1.0;
    const odSpeed = p.overdriveTimer > 0 ? 1.32 : 1.0;
    const baseSpd = p.cfg.baseSpeed * p.speedMult * odSpeed * hasteBoost;

    if (wantDash && p.dashCdTimer <= 0) {
      p.dashCdTimer = p.cfg.dashCd * (1 - p.dashCdr);
      p.dashActiveTimer = 0.18;
      p.invulnTimer = Math.max(p.invulnTimer, 0.32);
      if (Math.hypot(mv.x, mv.y) > 0.15) {
        const l = Math.hypot(mv.x, mv.y);
        p.dashDirX = mv.x / l;
        p.dashDirY = mv.y / l;
      } else {
        p.dashDirX = p.facingX;
        p.dashDirY = p.facingY;
      }
      this.sound.playDash();
      this._spawnBurst(p.x, p.y, p.cfg.color, 10);

      if ((p.upgradeStacks.speed || 0) >= 3) {
        const blast = this._calcHeroDamage(p, 1.5);
        this.slashes.push({ x: p.x, y: p.y, angle: 0, arcHalf: Math.PI, radius: 95, color: '#38bdf8', life: 0.2, maxLife: 0.2 });
        for (const e of this.enemies) {
          if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 95 + e.radius) {
            this._damageEnemy(e, blast.dmg, true, 0, 0, p);
          }
        }
      }
    }

    if (p.dashActiveTimer > 0) {
      p.dashActiveTimer -= dt;
      p.x += p.dashDirX * baseSpd * 2.85 * dt;
      p.y += p.dashDirY * baseSpd * 2.85 * dt;
    } else {
      p.x += mv.x * baseSpd * dt;
      p.y += mv.y * baseSpd * dt;
      if (Math.hypot(mv.x, mv.y) > 0.12) {
        const l = Math.hypot(mv.x, mv.y);
        p.facingX = mv.x / l;
        p.facingY = mv.y / l;
        if (Math.abs(mv.x) > 0.08) p.flipX = mv.x < 0;
      }
    }

    // Clamp cleanly to Multi-Room Dungeon rooms & corridors!
    this._clampEntityToDungeon(p, 5);

    if (wantSkill && p.skillCdTimer <= 0) this._castHeroSkill(p);
    if (wantUlti && p.ultiCdTimer <= 0) this._castHeroUlti(p);
    if (wantAtk && p.attackTimer <= 0) this._performPrimaryAttack(p);

    // Orbital Blades (+ Lv.3 Storm Scythe Evolution!)
    if (p.orbitBlades > 0) {
      const evolvedOrb = (p.upgradeStacks.orb_blade || 0) >= 3;
      p.orbitAngle += dt * (evolvedOrb ? 6.2 : 3.8);
      const orbR = evolvedOrb ? 78 : 64;
      const orbDmg = this._calcHeroDamage(p, evolvedOrb ? 0.9 : 0.55);
      for (let i = 0; i < p.orbitBlades; i++) {
        const a = p.orbitAngle + (i / p.orbitBlades) * Math.PI * 2;
        const ox = p.x + Math.cos(a) * orbR;
        const oy = p.y + Math.sin(a) * orbR;
        for (const e of this.enemies) {
          if (e.hp > 0 && (e._orbHitCd || 0) <= 0 && dist(ox, oy, e.x, e.y) < e.radius + (evolvedOrb ? 19 : 14)) {
            e._orbHitCd = evolvedOrb ? 0.18 : 0.26;
            this._damageEnemy(e, orbDmg.dmg, orbDmg.crit, Math.cos(a) * 65, Math.sin(a) * 65, p);
          }
        }
      }
    }
  }

  _updateCorridorGates(dt) {
    for (const row of this.gateRows) {
      if (row.left.flash > 0) row.left.flash -= dt;
      if (row.right.flash > 0) row.right.flash -= dt;
      if (row.triggered) continue;

      for (const p of this.players) {
        if (p.downed) continue;
        if (Math.abs(p.x - row.cx) <= 92 && Math.abs(p.y - row.y) <= 22) {
          row.triggered = true;
          // Jalur tengah/spawn Co-op (|x - cx| <= 34): otomatis pilih sisi bernilai lebih tinggi
          // agar rekan Co-op yang berjalan lurus tidak sengaja terkena debuff.
          const chosen = Math.abs(p.x - row.cx) <= 34
            ? (row.left.val >= row.right.val ? row.left : row.right)
            : (p.x < row.cx ? row.left : row.right);
          this._applyGateEffect(chosen);
          break;
        }
      }
    }
  }

  _applyGateEffect(gate) {
    const pos = gate.val >= 0;
    this.sound.playGate(pos);
    let txt = '';
    for (const p of this.players) {
      if (gate.kind === 'atk') {
        p.atkMult = Math.max(0.75, p.atkMult + gate.val / 100);
        txt = `ATK ${gate.val >= 0 ? '+' : ''}${gate.val}%`;
      } else if (gate.kind === 'hp') {
        p.maxHp = Math.max(70, p.maxHp + gate.val);
        if (gate.val > 0) p.hp = Math.min(p.maxHp, p.hp + gate.val);
        else p.hp = Math.min(p.maxHp, p.hp);
        txt = `MAX HP ${gate.val >= 0 ? '+' : ''}${gate.val}`;
      } else if (gate.kind === 'wolf') {
        const count = Math.max(1, gate.val);
        if (p === this.player) {
          for (let i = 0; i < count; i++) this.spawnPermanentWolf(p, false);
        }
        txt = `🐺 SERIGALA +${count}`;
      } else if (gate.kind === 'orb') {
        p.orbitBlades = clamp(p.orbitBlades + Math.max(1, gate.val), 0, 6);
        txt = `🔮 BILAH ORBIT +1`;
      } else if (gate.kind === 'aspd') {
        p.atkSpeedMult = Math.max(0.75, p.atkSpeedMult + gate.val / 100);
        txt = `ASPD ${gate.val >= 0 ? '+' : ''}${gate.val}%`;
      } else if (gate.kind === 'crit') {
        p.critChance = clamp(p.critChance + gate.val / 100, 0.05, 0.9);
        txt = `CRIT ${gate.val >= 0 ? '+' : ''}${gate.val}%`;
      } else if (gate.kind === 'xp') {
        p.xpMult = Math.max(0.8, p.xpMult + gate.val / 100);
        txt = `XP ${gate.val >= 0 ? '+' : ''}${gate.val}%`;
      }
    }
    this.pushBuffToast(txt, 3.2);
    this.addFloatText(this.player.x, this.player.y - 32, txt, pos ? '#4ade80' : '#f87171', 16);
    this._spawnBurst(this.player.x, this.player.y, pos ? '#4ade80' : '#ef4444', 14);
  }

  _hitGateWithAttack(hx, hy, radius) {
    let hitAny = false;
    for (const row of this.gateRows) {
      if (row.triggered) continue;
      if (Math.abs(hy - row.y) > radius + 24) continue;
      for (const side of [row.left, row.right]) {
        if (hx >= side.x1 - radius && hx <= side.x2 + radius && side.step > 0) {
          side.val = Math.min(60, side.val + side.step);
          side.flash = 0.14;
          hitAny = true;
        }
      }
    }
    if (hitAny) this.sound.playHit();
    return hitAny;
  }

  _calcHeroDamage(p, skillMult = 1) {
    const odMult = p.overdriveTimer > 0 ? 1.4 : 1.0;
    const raw = (p.baseAtk + p.baseAtkBonus) * p.atkMult * odMult * skillMult;
    const crit = Math.random() < p.critChance;
    const dmg = Math.max(1, Math.round(raw * (crit ? p.critMult : 1)));
    return { dmg, crit };
  }

  _findAimDirection(p, maxDist) {
    let nearest = null;
    let nearestD = maxDist;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d < nearestD) { nearestD = d; nearest = e; }
    }
    // Prioritize nearby Boss Seal Crystal if player moves close to shatter it!
    for (const cr of this.bossCrystals) {
      if (cr.hp > 0) {
        const cd = dist(p.x, p.y, cr.x, cr.y);
        if (cd < Math.min(130, nearestD)) {
          const dx = cr.x - p.x;
          const dy = cr.y - p.y;
          const l = Math.hypot(dx, dy) || 1;
          p.facingX = dx / l;
          p.facingY = dy / l;
          if (Math.abs(dx) > 2) p.flipX = dx < 0;
          return { x: p.facingX, y: p.facingY };
        }
      }
    }
    if (nearest) {
      const dx = nearest.x - p.x;
      const dy = nearest.y - p.y;
      const l = Math.hypot(dx, dy) || 1;
      p.facingX = dx / l;
      p.facingY = dy / l;
      if (Math.abs(dx) > 2) p.flipX = dx < 0;
      return { x: p.facingX, y: p.facingY };
    }
    // Aim toward nearby untriggered red Power-Gate if walking toward it!
    for (const row of this.gateRows) {
      if (!row.triggered && dist(p.x, p.y, row.cx, row.y) < 250 && p.y > row.y) {
        const targetPanel = row.right.val < row.left.val ? row.right : row.left;
        const gx = (targetPanel.x1 + targetPanel.x2) / 2;
        const dx = gx - p.x;
        const dy = row.y - p.y;
        const l = Math.hypot(dx, dy) || 1;
        return { x: dx / l, y: dy / l };
      }
    }
    return { x: p.facingX, y: p.facingY };
  }

  _pushHeroSwing(p, spec) {
    for (let i = this.swings.length - 1; i >= 0; i--) {
      if (this.swings[i].owner === p) this.swings.splice(i, 1);
    }
    this.swings.push({
      owner: p,
      x: p.x,
      y: p.y,
      ...spec,
    });
    if (this.swings.length > 16) this.swings.shift();
  }

  _performPrimaryAttack(p) {
    p.combatActiveTimer = 1.85;
    const odAspd = (p.overdriveTimer > 0 ? 1.6 : 1.0) * (p.hasteTimer > 0 ? 1.25 : 1.0);
    const interval = p.cfg.attackInterval / Math.max(0.4, p.atkSpeedMult * odAspd);
    p.attackTimer = interval;

    const step = p.comboStep;
    const isFinisher = step === 2;
    p.comboStep = (step + 1) % 3;
    p.comboWindow = 1.15;
    const comboMult = isFinisher ? 1.55 : step === 1 ? 1.15 : 1.0;

    const hasPhantomEvo = (p.upgradeStacks.aspd_up || 0) >= 3;
    const heroId = p.cfg.id;

    if (p.cfg.attackType === 'ranged_bow') {
      const dir = this._findAimDirection(p, 410);
      const aimAng = Math.atan2(dir.y, dir.x);
      const roll = this._calcHeroDamage(p, comboMult);
      this.sound.playArrow();

      this._pushHeroSwing(p, {
        angle: aimAng,
        arcHalf: 0,
        range: 36,
        weapon: RANGED_CAST_WEAPON[heroId] || 'bow',
        dirSign: 1,
        finisher: isFinisher,
        life: 0.21,
        maxLife: 0.21,
      });

      let projColor = isFinisher ? '#38bdf8' : '#fde047';
      let projSpeed = isFinisher ? 590 : 530;
      let projRadius = isFinisher ? 12 : 8;
      let projPierce = isFinisher ? 4 : 2;
      const projShape = WEAPON_BY_HERO[heroId] || 'arrow';

      if (heroId === 'nyxara') {
        projColor = isFinisher ? '#e0f2fe' : '#38bdf8';
        projSpeed = 620;
        projPierce = isFinisher ? 5 : 3;
      } else if (heroId === 'ignis') {
        projColor = isFinisher ? '#86efac' : '#4ade80';
        projRadius = isFinisher ? 14 : 10;
        projPierce = isFinisher ? 4 : 3;
      } else if (heroId === 'vael') {
        projColor = isFinisher ? '#ffffff' : '#fde047';
        projSpeed = 650;
        projPierce = isFinisher ? 5 : 4;
      }

      this.projectiles.push({
        owner: p,
        shape: projShape,
        x: p.x + dir.x * 18,
        y: p.y + dir.y * 18,
        vx: dir.x * projSpeed,
        vy: dir.y * projSpeed,
        radius: projRadius,
        dmg: roll.dmg,
        crit: roll.crit || isFinisher,
        pierce: projPierce,
        hitIds: new Set(),
        color: projColor,
        life: 0.95,
      });

      if (p.level >= 3 || isFinisher || p.overdriveTimer > 0) {
        [-0.14, 0.14].forEach((off) => {
          this.projectiles.push({
            owner: p,
            shape: projShape,
            x: p.x + Math.cos(aimAng + off) * 14,
            y: p.y + Math.sin(aimAng + off) * 14,
            vx: Math.cos(aimAng + off) * (projSpeed * 0.94),
            vy: Math.sin(aimAng + off) * (projSpeed * 0.94),
            radius: Math.max(6, projRadius - 2),
            dmg: Math.max(1, Math.round(roll.dmg * 0.55)),
            crit: false,
            pierce: 1,
            hitIds: new Set(),
            color: projColor,
            life: 0.8,
          });
        });
      }

      if (isFinisher && p.hasPrismRelic) this._firePrismRelicLasers(p, dir, roll.dmg);
      if (hasPhantomEvo) this._firePhantomBolt(p, dir);
      if (isFinisher && p === this.player) this.sound.hapticTap();
      return;
    }

    // Melee 3-Hit Combo (Raka, Kael, Garan, Damian)
    const range = Math.round(p.cfg.attackRange * (isFinisher ? 1.28 : 1.0) * (p.overdriveTimer > 0 ? 1.16 : 1.0));
    const dir = this._findAimDirection(p, range * 1.7);
    const angle = Math.atan2(dir.y, dir.x);
    const baseArc = p.cfg.attackType === 'melee_wide' ? 1.18 : p.cfg.attackType === 'melee_spear' ? 0.65 : 0.96;
    const arcHalf = isFinisher ? Math.min(2.15, baseArc * 1.32) : baseArc;
    const knock = (p.cfg.attackType === 'melee_spear' ? 210 : 125) * (isFinisher ? 1.5 : 1.0);

    this.sound.playSlash();
    const swingLife = isFinisher ? 0.28 : 0.22;
    this._pushHeroSwing(p, {
      angle,
      arcHalf,
      range,
      weapon: WEAPON_BY_HERO[heroId] || 'sword',
      dirSign: step === 1 ? -1 : 1,
      finisher: isFinisher,
      life: swingLife,
      maxLife: swingLife,
    });

    // Launch weapon-themed wave projectile on Finisher, Overdrive, or near Power-Gates!
    const nearGate = this.gateRows.some((g) => !g.triggered && dist(p.x, p.y, g.cx, g.y) < 260);
    if (nearGate || p.overdriveTimer > 0 || isFinisher) {
      const waveRoll = this._calcHeroDamage(p, p.overdriveTimer > 0 ? 0.95 : 0.78);
      this.projectiles.push({
        owner: p,
        shape: MELEE_WAVE_SHAPE[heroId] || 'wave',
        x: p.x + dir.x * 18,
        y: p.y + dir.y * 18,
        vx: dir.x * 480,
        vy: dir.y * 480,
        radius: isFinisher ? 14 : 11,
        dmg: waveRoll.dmg,
        crit: waveRoll.crit,
        pierce: p.overdriveTimer > 0 ? 3 : 2,
        hitIds: new Set(),
        color: p.overdriveTimer > 0 ? '#fde047' : p.cfg.color,
        life: 0.62,
      });
    }

    if (isFinisher && p.hasPrismRelic) this._firePrismRelicLasers(p, dir, this._calcHeroDamage(p, 0.9).dmg);
    if (hasPhantomEvo) this._firePhantomBolt(p, dir);
    this._hitGateWithAttack(p.x + dir.x * (range * 0.7), p.y + dir.y * (range * 0.7), range * 0.6);

    const roll = this._calcHeroDamage(p, comboMult);
    let landedFinisher = false;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d <= range + e.radius) {
        const toE = Math.atan2(e.y - p.y, e.x - p.x);
        const diff = Math.abs(Math.atan2(Math.sin(toE - angle), Math.cos(toE - angle)));
        if (diff <= arcHalf || d < p.radius + e.radius + 14) {
          this._damageEnemy(e, roll.dmg, roll.crit || isFinisher, Math.cos(toE) * knock, Math.sin(toE) * knock, p);
          landedFinisher = isFinisher;
          // Damian Rank-S Thunder Paladin passive: hammer hits arc bonus lightning!
          if (heroId === 'damian' && (isFinisher || Math.random() < 0.45)) {
            for (const other of this.enemies) {
              if (other !== e && other.hp > 0 && dist(e.x, e.y, other.x, other.y) <= 165) {
                this.lightnings.push({ x1: e.x, y1: e.y, x2: other.x, y2: other.y, life: 0.14 });
                this._damageEnemy(other, Math.round(roll.dmg * 0.6), true, 0, 0, p, true);
                break;
              }
            }
          }
        }
      }
    }
    if (landedFinisher) {
      if (p === this.player) this.sound.hapticTap();
      if (!this.isCoop) this.hitStopTimer = 0.025;
    }

    const hitX = p.x + dir.x * 38;
    const hitY = p.y + dir.y * 38;
    for (const c of this.crates) {
      if (c.hp > 0 && dist(hitX, hitY, c.x, c.y) <= range * 0.8 + c.radius) {
        this._damageCrate(c, roll.dmg);
      }
    }
    for (const b of [...this.barrels]) {
      if (b.hp > 0 && dist(hitX, hitY, b.x, b.y) <= range * 0.8 + b.radius) {
        b.hp -= roll.dmg;
        b.flash = 0.12;
        if (b.hp <= 0) this._detonateBarrel(b);
      }
    }
    for (const pr of this.prisms) {
      if (pr.cd <= 0 && dist(hitX, hitY, pr.x, pr.y) <= range + pr.radius) {
        this._triggerMirrorPrism(pr, p, roll.dmg);
      }
    }
    for (const cr of [...this.bossCrystals]) {
      if (cr.hp > 0 && dist(hitX, hitY, cr.x, cr.y) <= range * 0.85 + cr.radius) {
        this._damageBossCrystal(cr, roll.dmg);
      }
    }
  }

  _firePrismRelicLasers(p, dir, baseDmg) {
    const baseA = Math.atan2(dir.y, dir.x);
    [-0.22, 0.22].forEach((off) => {
      const a = baseA + off;
      this.projectiles.push({
        owner: p,
        shape: 'crystal',
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * 600,
        vy: Math.sin(a) * 600,
        radius: 8,
        dmg: Math.max(4, Math.round(baseDmg * 0.7)),
        crit: true,
        pierce: 3,
        hitIds: new Set(),
        color: '#38bdf8',
        life: 0.85,
      });
    });
  }

  _firePhantomBolt(p, dir) {
    const roll = this._calcHeroDamage(p, 0.65);
    this.projectiles.push({
      owner: p,
      shape: 'shadow_blade',
      x: p.x - dir.y * 12,
      y: p.y + dir.x * 12,
      vx: dir.x * 540,
      vy: dir.y * 540,
      radius: 7,
      dmg: roll.dmg,
      crit: false,
      pierce: 2,
      hitIds: new Set(),
      color: '#c084fc',
      life: 0.75,
    });
  }

  _triggerMirrorPrism(prism, owner, dmg) {
    prism.cd = 0.55;
    this.sound.playArrow();
    this._spawnBurst(prism.x, prism.y, '#38bdf8', 10);
    for (let k = 0; k < 3; k++) {
      const target = this.enemies[(k * 2) % Math.max(1, this.enemies.length)];
      const a = target ? Math.atan2(target.y - prism.y, target.x - prism.x) + (k - 1) * 0.12 : (k / 3) * Math.PI * 2;
      this.projectiles.push({
        owner,
        shape: 'crystal',
        x: prism.x, y: prism.y,
        vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
        radius: 9, dmg: Math.round(dmg * 1.15), crit: true,
        pierce: 3, hitIds: new Set(), color: '#38bdf8', life: 0.9,
      });
    }
  }

  _castHeroSkill(p) {
    p.combatActiveTimer = 2.2;
    p.skillCdTimer = p.cfg.skillCd * (1 - p.cdr);
    this.sound.playSkill();
    const id = p.cfg.id;

    if (id === 'raka') {
      const roll = this._calcHeroDamage(p, 2.2);
      this.slashes.push({
        x: p.x, y: p.y, angle: 0, arcHalf: Math.PI, radius: 132,
        color: '#c084fc', life: 0.24, maxLife: 0.24,
      });
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 132 + e.radius) {
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          this._damageEnemy(e, roll.dmg, true, Math.cos(a) * 190, Math.sin(a) * 190, p);
        }
      }
      p.invulnTimer = Math.max(p.invulnTimer, 0.35);
      this.addFloatText(p.x, p.y - 28, 'TEBASAN GERHANA!', '#c084fc', 14);
    } else if (id === 'mina') {
      const dir = this._findAimDirection(p, 420);
      const baseA = Math.atan2(dir.y, dir.x);
      const roll = this._calcHeroDamage(p, 1.35);
      for (let i = -3; i <= 3; i++) {
        const a = baseA + i * 0.16;
        this.projectiles.push({
          owner: p,
          x: p.x, y: p.y,
          vx: Math.cos(a) * 500, vy: Math.sin(a) * 500,
          radius: 9, dmg: roll.dmg, crit: roll.crit,
          pierce: 3, slowOnHit: 2.5, hitIds: new Set(),
          color: '#38bdf8', life: 0.9,
        });
      }
      this.addFloatText(p.x, p.y - 28, 'PANAH KIPAS!', '#fde047', 14);
    } else if (id === 'kael') {
      const dir = this._findAimDirection(p, 360);
      const baseA = Math.atan2(dir.y, dir.x);
      const roll = this._calcHeroDamage(p, 1.8);
      this._pushHeroSwing(p, {
        angle: baseA,
        arcHalf: 1.45,
        range: Math.round(p.cfg.attackRange * 1.3),
        weapon: 'sword',
        dirSign: 1,
        finisher: true,
        life: 0.24,
        maxLife: 0.24,
      });
      [-0.22, 0, 0.22].forEach((off) => {
        const a = baseA + off;
        this.projectiles.push({
          owner: p,
          shape: 'fire_slash',
          x: p.x, y: p.y,
          vx: Math.cos(a) * 410, vy: Math.sin(a) * 410,
          radius: 18, dmg: roll.dmg, crit: true,
          pierce: 5, hitIds: new Set(),
          color: '#fb923c', life: 0.85,
        });
      });
      this.addFloatText(p.x, p.y - 28, 'GELOMBANG BARA!', '#fb923c', 14);
    } else if (id === 'garan') {
      const heal = Math.round(p.maxHp * 0.24);
      for (const allyHero of this.players) {
        if (!allyHero.downed && dist(p.x, p.y, allyHero.x, allyHero.y) <= 200) {
          allyHero.hp = Math.min(allyHero.maxHp, allyHero.hp + heal);
          allyHero.invulnTimer = Math.max(allyHero.invulnTimer, 0.8);
        }
      }
      const roll = this._calcHeroDamage(p, 1.9);
      this.slashes.push({
        x: p.x, y: p.y, angle: 0, arcHalf: Math.PI, radius: 135,
        color: '#fde047', life: 0.26, maxLife: 0.26,
      });
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 135 + e.radius) {
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          e.slowTimer = 2.0;
          this._damageEnemy(e, roll.dmg, roll.crit, Math.cos(a) * 290, Math.sin(a) * 290, p);
        }
      }
      this.addFloatText(p.x, p.y - 28, `🛡️ AEGIS TIM +${heal} HP`, '#86efac', 14);
    } else if (id === 'nyxara') {
      const roll = this._calcHeroDamage(p, 1.65);
      this.prisms.push({ x: p.x, y: p.y, radius: 20, cd: 0, tempLife: 10.0 });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        this.projectiles.push({
          owner: p,
          x: p.x, y: p.y,
          vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
          radius: 9, dmg: roll.dmg, crit: true,
          pierce: 4, slowOnHit: 2.2, hitIds: new Set(),
          color: '#38bdf8', life: 0.85,
        });
      }
      p.invulnTimer = Math.max(p.invulnTimer, 0.45);
      this.addFloatText(p.x, p.y - 28, '💎 PRISMA CERMIN!', '#38bdf8', 14);
    } else if (id === 'damian') {
      const roll = this._calcHeroDamage(p, 2.25);
      p.invulnTimer = Math.max(p.invulnTimer, 0.9);
      const targets = [...this.enemies]
        .filter((e) => e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 340)
        .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))
        .slice(0, 5);
      targets.forEach((e) => {
        this.lightnings.push({ x1: p.x, y1: p.y - 16, x2: e.x, y2: e.y, life: 0.24 });
        e.slowTimer = Math.max(e.slowTimer, 1.8);
        this._damageEnemy(e, roll.dmg, true, 0, 0, p, true);
      });
      this.slashes.push({ x: p.x, y: p.y, angle: 0, arcHalf: Math.PI, radius: 130, color: '#facc15', life: 0.24, maxLife: 0.24 });
      this.addFloatText(p.x, p.y - 28, '⚡ SAMBARAN RANK-S!', '#facc15', 14);
    } else if (id === 'ignis') {
      const dir = this._findAimDirection(p, 380);
      const baseA = Math.atan2(dir.y, dir.x);
      const roll = this._calcHeroDamage(p, 1.6);
      for (let i = -4; i <= 4; i++) {
        const a = baseA + i * 0.13;
        this.projectiles.push({
          owner: p,
          x: p.x, y: p.y,
          vx: Math.cos(a) * 470, vy: Math.sin(a) * 470,
          radius: 12, dmg: roll.dmg, crit: true,
          pierce: 4, hitIds: new Set(),
          color: '#4ade80', life: 0.85,
        });
      }
      this.addFloatText(p.x, p.y - 28, '🐉 NAPAS NAGA ZAMRUD!', '#4ade80', 14);
    } else if (id === 'vael') {
      const roll = this._calcHeroDamage(p, 1.85);
      const heal = Math.round(p.maxHp * 0.2);
      for (const allyHero of this.players) {
        if (!allyHero.downed && dist(p.x, p.y, allyHero.x, allyHero.y) <= 220) {
          allyHero.hp = Math.min(allyHero.maxHp, allyHero.hp + heal);
        }
      }
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        this.projectiles.push({
          owner: p,
          x: p.x, y: p.y,
          vx: Math.cos(a) * 620, vy: Math.sin(a) * 620,
          radius: 10, dmg: roll.dmg, crit: true,
          pierce: 5, hitIds: new Set(),
          color: '#fde047', life: 0.9,
        });
      }
      this.addFloatText(p.x, p.y - 28, `☀️ TOMBAK KOSMIK +${heal} HP!`, '#fde047', 14);
    }
  }

  _castHeroUlti(p) {
    p.combatActiveTimer = 2.6;
    p.ultiCdTimer = p.cfg.ultiCd * (1 - p.cdr);
    this.sound.playUlti();
    this.shake = 9;
    const id = p.cfg.id;

    if (id === 'raka') {
      // Active Shadow Nova burst around Raka + 2 tactical mortal shadows (11s)
      const novaRoll = this._calcHeroDamage(p, 2.15);
      this.slashes.push({
        x: p.x, y: p.y, angle: 0, arcHalf: Math.PI, radius: 160,
        color: '#c084fc', life: 0.3, maxLife: 0.3,
      });
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 160 + e.radius) {
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          this._damageEnemy(e, novaRoll.dmg, true, Math.cos(a) * 210, Math.sin(a) * 210, p);
        }
      }
      const specs = [
        { kind: 'fenrir', sprite: 'fenrir', scale: 3.0, spd: 205 },
        { kind: 'jailer', sprite: 'ally_jailer', scale: 2.7, spd: 190 },
      ];
      specs.forEach((s, idx) => {
        const myTemps = this.allies.filter((al) => al.owner === p && !al.permanent);
        if (myTemps.length >= 2) {
          const oldIdx = this.allies.indexOf(myTemps[0]);
          if (oldIdx >= 0) this.allies.splice(oldIdx, 1);
        }
        const a = idx * Math.PI;
        const maxHp = Math.round(p.maxHp * 0.7);
        this.allies.push({
          owner: p,
          kind: s.kind,
          sprite: s.sprite,
          isAlpha: false,
          isHeavy: false,
          x: p.x + Math.cos(a) * 45,
          y: p.y + Math.sin(a) * 45,
          radius: 14,
          scale: s.scale,
          speed: s.spd,
          dmgFactor: 0.36,
          maxHp,
          hp: maxHp,
          respawnTimer: 0,
          hurtCd: 0,
          atkTimer: 0.25,
          permanent: false,
          life: 11,
          flipX: false,
          animTime: 0,
        });
      });
      this._spawnBurst(p.x, p.y, '#c084fc', 24);
      this.addFloatText(p.x, p.y - 34, '🐺 BANGKIT, PASUKAN BAYANGAN!', '#c084fc', 16);
    } else if (id === 'mina') {
      const roll = this._calcHeroDamage(p, 2.4);
      for (let i = 0; i < 14; i++) {
        const target = this.enemies[i % Math.max(1, this.enemies.length)];
        const tx = target ? target.x + (Math.random() - 0.5) * 60 : p.x + (Math.random() - 0.5) * 260;
        const ty = target ? target.y + (Math.random() - 0.5) * 60 : p.y + (Math.random() - 0.5) * 260;
        this.telegraphs.push({
          friendly: true,
          owner: p,
          x: tx, y: ty, radius: 58,
          timer: 0.12 + i * 0.05,
          maxTimer: 0.25,
          dmg: roll.dmg,
          color: '#fde047',
        });
      }
      this.addFloatText(p.x, p.y - 34, '☄️ HUJAN PANAH JIWA!', '#fde047', 16);
    } else if (id === 'kael') {
      p.overdriveTimer = 7.0;
      const roll = this._calcHeroDamage(p, 3.2);
      this.slashes.push({
        x: p.x, y: p.y, angle: 0, arcHalf: Math.PI, radius: 195,
        color: '#ef4444', life: 0.35, maxLife: 0.35,
      });
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 195 + e.radius) {
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          this._damageEnemy(e, roll.dmg, true, Math.cos(a) * 260, Math.sin(a) * 260, p);
        }
      }
      this._spawnBurst(p.x, p.y, '#fb923c', 26);
      this.addFloatText(p.x, p.y - 34, '💥 LEDAKAN SURYA + OVERDRIVE!', '#fb923c', 16);
    } else if (id === 'garan') {
      const roll = this._calcHeroDamage(p, 3.4);
      p.invulnTimer = Math.max(p.invulnTimer, 1.8);
      this.slashes.push({
        x: p.x, y: p.y, angle: 0, arcHalf: Math.PI, radius: 220,
        color: '#facc15', life: 0.38, maxLife: 0.38,
      });
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 220 + e.radius) {
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          e.slowTimer = 3.5;
          this._damageEnemy(e, roll.dmg, true, Math.cos(a) * 320, Math.sin(a) * 320, p);
        }
      }
      this._spawnBurst(p.x, p.y, '#fde047', 26);
      this.addFloatText(p.x, p.y - 34, '⚡ HANTAMAN BUMI RANK-A!', '#fde047', 16);
    } else if (id === 'nyxara') {
      const roll = this._calcHeroDamage(p, 2.7);
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        this.projectiles.push({
          owner: p,
          x: p.x, y: p.y,
          vx: Math.cos(a) * 590, vy: Math.sin(a) * 590,
          radius: 11, dmg: roll.dmg, crit: true,
          pierce: 6, slowOnHit: 4.0, hitIds: new Set(),
          color: '#7dd3fc', life: 1.0,
        });
      }
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 260) {
          e.slowTimer = 4.2;
          this._damageEnemy(e, Math.round(roll.dmg * 0.8), true, 0, 0, p);
        }
      }
      this._spawnBurst(p.x, p.y, '#38bdf8', 28);
      this.addFloatText(p.x, p.y - 34, '❄️ LEDAKAN 16 KRISTAL CERMIN!', '#38bdf8', 16);
    } else if (id === 'damian') {
      p.overdriveTimer = Math.max(p.overdriveTimer, 6.0);
      const roll = this._calcHeroDamage(p, 2.8);
      for (let i = 0; i < 12; i++) {
        const target = this.enemies[i % Math.max(1, this.enemies.length)];
        const tx = target ? target.x + (Math.random() - 0.5) * 45 : p.x + (Math.random() - 0.5) * 240;
        const ty = target ? target.y + (Math.random() - 0.5) * 45 : p.y + (Math.random() - 0.5) * 240;
        this.telegraphs.push({
          friendly: true,
          owner: p,
          x: tx, y: ty, radius: 68,
          timer: 0.08 + i * 0.05,
          maxTimer: 0.22,
          dmg: roll.dmg,
          color: '#facc15',
        });
      }
      this._spawnBurst(p.x, p.y, '#facc15', 26);
      this.addFloatText(p.x, p.y - 34, '🌩️ PENGHAKIMAN PETIR RANK-S!', '#facc15', 16);
    } else if (id === 'ignis') {
      const roll = this._calcHeroDamage(p, 2.9);
      this._spawnExtractedShadow(p, 'shadow_brute', true);
      for (let i = 0; i < 10; i++) {
        const target = this.enemies[i % Math.max(1, this.enemies.length)];
        const tx = target ? target.x + (Math.random() - 0.5) * 55 : p.x + (Math.random() - 0.5) * 250;
        const ty = target ? target.y + (Math.random() - 0.5) * 55 : p.y + (Math.random() - 0.5) * 250;
        this.telegraphs.push({
          friendly: true,
          owner: p,
          x: tx, y: ty, radius: 72,
          timer: 0.1 + i * 0.06,
          maxTimer: 0.26,
          dmg: roll.dmg,
          color: '#4ade80',
        });
      }
      this._spawnBurst(p.x, p.y, '#4ade80', 26);
      this.addFloatText(p.x, p.y - 34, '☄️ METEOR NAGA TULANG!', '#4ade80', 16);
    } else if (id === 'vael') {
      // VAEL SIGNATURE ULTI: CHRONO TIME-STOP (Freezes all enemies & enemy projectiles for 4.0s!)
      this.timeStopTimer = 4.0;
      p.invulnTimer = Math.max(p.invulnTimer, 1.5);
      const roll = this._calcHeroDamage(p, 3.0);
      this.slashes.push({
        x: p.x, y: p.y, angle: 0, arcHalf: Math.PI, radius: 240,
        color: '#fde047', life: 0.45, maxLife: 0.45,
      });
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(p.x, p.y, e.x, e.y) <= 260 + e.radius) {
          this._damageEnemy(e, roll.dmg, true, 0, 0, p);
        }
      }
      this._spawnBurst(p.x, p.y, '#fde047', 30);
      this.addFloatText(p.x, p.y - 40, '⏳ WAKTU DIBEKUKAN (4 DETIK)!!', '#fde047', 17);
    }
  }

  _nearestLivingHero(x, y) {
    let best = this.player;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.downed || p.hp <= 0) continue;
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best || this.player;
  }

  _damageAlly(a, dmg) {
    if (!a || (a.respawnTimer || 0) > 0) return;
    a.hp = (a.hp ?? 60) - dmg;
    if (a.hp <= 0) {
      this._spawnBurst(a.x, a.y, '#a855f7', 10);
      if (a.permanent) {
        a.hp = 0;
        a.respawnTimer = 9.0;
        this.addFloatText(a.x, a.y - 24, '🐺 FENRIR PULIH 9d...', '#c084fc', 11);
      } else {
        a.life = 0;
      }
    }
  }

  _updateAllies(dt) {
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i];
      const owner = a.owner || this.player;
      a.animTime += dt;
      if (a.hurtCd > 0) a.hurtCd -= dt;
      if (a.atkTimer > 0) a.atkTimer -= dt;

      // Permanent wolf recovering in shadow wisp state (9s cooldown after taking too much damage)
      if ((a.respawnTimer || 0) > 0) {
        a.respawnTimer -= dt;
        const slotAng = this.time * 1.6 + i * 2.1;
        a.x += (owner.x + Math.cos(slotAng) * 38 - a.x) * Math.min(1, dt * 7);
        a.y += (owner.y + Math.sin(slotAng) * 38 - a.y) * Math.min(1, dt * 7);
        if (a.respawnTimer <= 0) {
          a.respawnTimer = 0;
          a.hp = a.maxHp || 90;
          this._spawnBurst(a.x, a.y, '#c084fc', 10);
          this.addFloatText(a.x, a.y - 24, '🐺 FENRIR PULIH!', '#c084fc', 12);
        }
        continue;
      }

      if (!a.permanent) {
        a.life -= dt;
        if (a.life <= 0) {
          this._spawnBurst(a.x, a.y, '#a855f7', 8);
          this.allies.splice(i, 1);
          continue;
        }
      }

      // Enemies colliding with shadows deal contact damage so shadows cannot tank infinite hordes!
      if (this.timeStopTimer <= 0 && (a.hurtCd || 0) <= 0) {
        for (const e of this.enemies) {
          if (e.hp > 0 && dist(a.x, a.y, e.x, e.y) <= a.radius + e.radius) {
            a.hurtCd = 0.75;
            this._damageAlly(a, Math.max(5, Math.round((e.atk || 14) * 0.6)));
            break;
          }
        }
        if ((a.respawnTimer || 0) > 0) continue;
        if (!a.permanent && a.life <= 0) {
          this._spawnBurst(a.x, a.y, '#a855f7', 8);
          this.allies.splice(i, 1);
          continue;
        }
      }

      // Command Link: shadows ONLY hunt aggressively when their master is actively fighting!
      // When the player stands idle/passive, shadows hold guard beside their master and only do weak defensive nips.
      const masterFighting = !owner.downed && (owner.combatActiveTimer || 0) > 0;
      const leashFromOwner = masterFighting ? 215 : 58;

      let target = null;
      let bestD = leashFromOwner;
      if (!owner.downed) {
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const dOwner = dist(owner.x, owner.y, e.x, e.y);
          if (dOwner > leashFromOwner) continue;
          const dScore = masterFighting ? dist(a.x, a.y, e.x, e.y) : dOwner;
          if (dScore < bestD) {
            bestD = dScore;
            target = e;
          }
        }
      }

      if (target && dist(a.x, a.y, owner.x, owner.y) <= 245) {
        const dx = target.x - a.x;
        const dy = target.y - a.y;
        const l = Math.hypot(dx, dy) || 1;
        a.flipX = dx < 0;
        if (l > target.radius + 14) {
          const moveSpd = masterFighting ? a.speed : a.speed * 0.65;
          a.x += (dx / l) * moveSpd * dt;
          a.y += (dy / l) * moveSpd * dt;
        }
        if (l <= target.radius + 26 && a.atkTimer <= 0) {
          a.atkTimer = !masterFighting ? 1.5 : (a.isAlpha ? 0.85 : a.isHeavy ? 1.18 : 1.05);
          const factor = a.dmgFactor || 0.28;
          const rawDmg = (owner.baseAtk + owner.baseAtkBonus) * owner.atkMult * factor * owner.summonDmgMult;
          const dmg = Math.max(3, Math.round(rawDmg * (masterFighting ? 1.0 : 0.35)));
          const isCrit = masterFighting && a.isAlpha && Math.random() < 0.22;
          const kb = masterFighting ? 22 : 0;
          this._damageEnemy(target, dmg, isCrit, (dx / l) * kb, (dy / l) * kb, owner, true);
          this._spawnBurst(target.x, target.y, a.isAlpha ? '#fde047' : '#c084fc', 4);
          // Melee clash recoil wears down shadow durability
          const recoil = Math.max(4, Math.round((target.atk || 14) * (target.isBoss ? 0.8 : target.isElite ? 0.6 : 0.4)));
          this._damageAlly(a, recoil);
          if (!a.permanent && a.life <= 0) {
            this.allies.splice(i, 1);
            continue;
          }
        }
      } else {
        const slotAng = this.time * 1.8 + i * 2.1;
        const tx = owner.x + Math.cos(slotAng) * 44;
        const ty = owner.y + Math.sin(slotAng) * 44;
        if (dist(a.x, a.y, owner.x, owner.y) > 360) {
          a.x = tx;
          a.y = ty;
        } else {
          const dx = tx - a.x;
          const dy = ty - a.y;
          a.x += dx * Math.min(1, dt * 6.5);
          a.y += dy * Math.min(1, dt * 6.5);
          if (Math.abs(dx) > 1) a.flipX = dx < 0;
        }
      }
      this._clampEntityToDungeon(a, 3);
    }
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (this._hitGateWithAttack(pr.x, pr.y, pr.radius)) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (!this._isPointInWalkable(pr.x, pr.y, 3)) {
        this._spawnBurst(pr.x, pr.y, pr.color, 3);
        this.projectiles.splice(i, 1);
        continue;
      }

      for (const prism of this.prisms) {
        if (prism.cd <= 0 && dist(pr.x, pr.y, prism.x, prism.y) <= pr.radius + prism.radius) {
          this._triggerMirrorPrism(prism, pr.owner || this.player, pr.dmg);
        }
      }

      let removed = pr.life <= 0;
      if (!removed) {
        for (const e of this.enemies) {
          if (e.hp <= 0 || pr.hitIds.has(e)) continue;
          if (dist(pr.x, pr.y, e.x, e.y) <= pr.radius + e.radius) {
            pr.hitIds.add(e);
            if (pr.slowOnHit) e.slowTimer = Math.max(e.slowTimer, pr.slowOnHit);
            const l = Math.hypot(pr.vx, pr.vy) || 1;
            this._damageEnemy(e, pr.dmg, pr.crit, (pr.vx / l) * 95, (pr.vy / l) * 95, pr.owner);
            pr.pierce -= 1;
            if (pr.pierce <= 0) {
              removed = true;
              break;
            }
          }
        }
      }

      if (!removed) {
        for (const c of this.crates) {
          if (c.hp > 0 && dist(pr.x, pr.y, c.x, c.y) <= pr.radius + c.radius) {
            this._damageCrate(c, pr.dmg);
            removed = true;
            break;
          }
        }
      }

      if (!removed) {
        for (const b of [...this.barrels]) {
          if (b.hp > 0 && dist(pr.x, pr.y, b.x, b.y) <= pr.radius + b.radius) {
            b.hp -= pr.dmg;
            b.flash = 0.12;
            if (b.hp <= 0) this._detonateBarrel(b);
            removed = true;
            break;
          }
        }
      }
      if (!removed) {
        for (const cr of [...this.bossCrystals]) {
          if (cr.hp > 0 && dist(pr.x, pr.y, cr.x, cr.y) <= pr.radius + cr.radius) {
            this._damageBossCrystal(cr, pr.dmg);
            removed = true;
            break;
          }
        }
      }
      if (removed) this.projectiles.splice(i, 1);
    }

    // Freeze enemy projectiles during Vael's Time-Stop!
    if (this.timeStopTimer > 0) return;

    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      ep.life -= dt;
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;
      if (ep.life <= 0 || !this._isPointInWalkable(ep.x, ep.y, 3)) {
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      let blockedByPillar = false;
      for (const pil of this.pillars) {
        if (dist(ep.x, ep.y, pil.x, pil.y) <= ep.radius + pil.radius) {
          this._spawnBurst(ep.x, ep.y, '#94a3b8', 5);
          blockedByPillar = true;
          break;
        }
      }
      if (blockedByPillar) {
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      for (const p of this.players) {
        if (!p.downed && dist(ep.x, ep.y, p.x, p.y) <= ep.radius + p.radius) {
          this._damagePlayer(p, ep.dmg);
          this.enemyProjectiles.splice(i, 1);
          break;
        }
      }
    }
  }

  _updateEnemies(dt) {
    const frozen = this.timeStopTimer > 0;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemies.splice(i, 1);
        continue;
      }
      if (e.hurtFlash > 0) e.hurtFlash -= dt;
      if (e._orbHitCd > 0) e._orbHitCd -= dt;

      if (frozen) continue;

      e.animTime += dt;
      if (e.slowTimer > 0) e.slowTimer -= dt;

      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vx *= Math.pow(0.04, dt);
      e.vy *= Math.pow(0.04, dt);

      const nearestHero = this._nearestLivingHero(e.x, e.y);
      let targetObj = nearestHero;
      let targetingCore = false;
      if (this.soulCore && !e.isBoss && dist(e.x, e.y, this.soulCore.x, this.soulCore.y) < dist(e.x, e.y, nearestHero.x, nearestHero.y) + 65) {
        targetObj = this.soulCore;
        targetingCore = true;
      }

      const dx = targetObj.x - e.x;
      const dy = targetObj.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.flipX = dx < 0;
      const bossEnrageSpd = e.isBoss ? 1.14 : 1.25;
      const spdMult = (e.slowTimer > 0 ? 0.5 : 1.0) * (e.enraged ? bossEnrageSpd : 1.0);

      if (e.isBoss) {
        this._updateBossAI(e, nearestHero, dx, dy, d, spdMult, dt);
      } else if (e.explodes) {
        if (!e.fusing) {
          e.x += (dx / d) * e.speed * spdMult * dt;
          e.y += (dy / d) * e.speed * spdMult * dt;
          if (d < 54) {
            e.fusing = true;
            e.fuseTimer = 0.65;
            this.telegraphs.push({
              friendly: false,
              x: e.x, y: e.y, radius: 68,
              timer: 0.65, maxTimer: 0.65,
              dmg: e.atk, color: '#f97316',
            });
          }
        } else {
          e.fuseTimer -= dt;
          e.hurtFlash = 0.1;
          if (e.fuseTimer <= 0) {
            e.hp = 0;
            this._spawnBurst(e.x, e.y, '#f97316', 16);
            this.enemies.splice(i, 1);
            continue;
          }
        }
      } else if (e.ranged) {
        if (d > 230) {
          e.x += (dx / d) * e.speed * spdMult * dt;
          e.y += (dy / d) * e.speed * spdMult * dt;
        } else if (d < 135) {
          e.x -= (dx / d) * e.speed * 0.6 * spdMult * dt;
          e.y -= (dy / d) * e.speed * 0.6 * spdMult * dt;
        }
        e.shootTimer -= dt;
        if (e.shootTimer <= 0 && d < 390) {
          e.shootTimer = 2.3;
          this.enemyProjectiles.push({
            x: e.x, y: e.y,
            vx: (dx / d) * 195, vy: (dy / d) * 195,
            radius: 7, dmg: e.atk, color: '#d946ef', life: 2.3,
          });
        }
      } else {
        e.x += (dx / d) * e.speed * spdMult * dt;
        e.y += (dy / d) * e.speed * spdMult * dt;
      }

      // Elite Mutator Combat Abilities (BLITZ / FROST / MOLTEN / BERSERK)
      if (e.isElite && e.affix) {
        if (e.affix === 'BERSERK' && !e.enraged && e.hp <= e.maxHp * 0.6) {
          e.enraged = true;
          e.atk = Math.round(e.atk * 1.22);
          this._spawnBurst(e.x, e.y, '#ef4444', 14);
          this.addFloatText(e.x, e.y - 34, '🩸 ELITE AMUK!', '#ef4444', 13);
        } else if (e.affix !== 'BERSERK') {
          e.affixTimer = (e.affixTimer ?? 2.2) - dt;
          if (e.affixTimer <= 0 && d < 370) {
            if (e.affix === 'BLITZ') {
              e.affixTimer = 2.5;
              e.vx += (dx / d) * 355;
              e.vy += (dy / d) * 355;
              this._spawnBurst(e.x, e.y, '#38bdf8', 8);
            } else if (e.affix === 'FROST') {
              e.affixTimer = 3.1;
              for (let k = 0; k < 6; k++) {
                const a = (k / 6) * Math.PI * 2 + this.time;
                this.enemyProjectiles.push({
                  x: e.x, y: e.y,
                  vx: Math.cos(a) * 195, vy: Math.sin(a) * 195,
                  radius: 7, dmg: Math.round(e.atk * 0.9), color: '#38bdf8', life: 2.1,
                });
              }
            } else if (e.affix === 'MOLTEN') {
              e.affixTimer = 3.3;
              this.telegraphs.push({
                friendly: false,
                x: nearestHero.x,
                y: nearestHero.y,
                radius: 62,
                timer: 0.9,
                maxTimer: 0.9,
                dmg: e.atk,
                color: '#f97316',
              });
            }
          }
        }
      }

      for (let j = i - 1; j >= Math.max(0, i - 10); j--) {
        const o = this.enemies[j];
        if (!o || o.hp <= 0) continue;
        const sx = e.x - o.x;
        const sy = e.y - o.y;
        const sd = Math.hypot(sx, sy);
        const minD = (e.radius + o.radius) * 0.85;
        if (sd > 0.01 && sd < minD) {
          const push = (minD - sd) * 0.5;
          e.x += (sx / sd) * push;
          e.y += (sy / sd) * push;
          o.x -= (sx / sd) * push;
          o.y -= (sy / sd) * push;
        }
      }

      this._clampEntityToDungeon(e, 4);

      if (!e.explodes) {
        if (targetingCore && this.soulCore && dist(e.x, e.y, this.soulCore.x, this.soulCore.y) <= e.radius + this.soulCore.radius) {
          if ((e._coreHitCd || 0) <= 0) {
            e._coreHitCd = 0.8;
            this.soulCore.hp = Math.max(0, this.soulCore.hp - e.atk);
            this.soulCore.hurtFlash = 0.14;
            this.addFloatText(this.soulCore.x, this.soulCore.y - 34, `💎 -${e.atk}`, '#f87171', 14);
            if (this.soulCore.hp <= 0) {
              this._finishStage(false);
              return;
            }
          }
        }
        if (e._coreHitCd > 0) e._coreHitCd -= dt;

        // Stunned Boss cannot deal contact damage so melee heroes can punish freely!
        if (!(e.isBoss && (e.stunTimer || 0) > 0)) {
          for (const p of this.players) {
            if (!p.downed && dist(e.x, e.y, p.x, p.y) <= e.radius + p.radius - 3) {
              this._damagePlayer(p, e.atk, e);
            }
          }
        }
      }
    }
  }

  _stunBoss(b, duration = 2.5, banner = '💫 BOS PUSING!', dealChunk = true) {
    if (!b || b.hp <= 0) return;
    b.stunTimer = Math.max(b.stunTimer || 0, duration);
    b.windupTimer = 0;
    b.chargeTimer = 0;
    b.exhaustTimer = 0;
    b.actionTimer = Math.max(b.actionTimer, 1.8);
    this.shake = 12;
    this.sound.hapticHeavy?.();
    this.sound.playUlti?.();
    this._spawnBurst(b.x, b.y, '#fde047', 26);
    this.addFloatText(b.x, b.y - 54, banner, '#fde047', 16);
    // Drop guaranteed healing orb when stunning Boss!
    this.pickups.push({
      kind: 'heal',
      x: b.x + (Math.random() < 0.5 ? -38 : 38),
      y: b.y + 24,
      val: 34,
    });
    if (dealChunk) {
      const chunk = Math.max(24, Math.round(b.maxHp * 0.065));
      this._damageEnemy(b, chunk, true, 0, 0, this.player, true);
    }
  }

  _damageBossCrystal(cr, dmg) {
    if (!cr || cr.hp <= 0) return;
    cr.hp -= dmg;
    cr.flash = 0.12;
    this.sound.playHit?.();
    if (cr.hp <= 0) {
      this._spawnBurst(cr.x, cr.y, '#38bdf8', 20);
      this.bossCrystals = this.bossCrystals.filter((item) => item.hp > 0);
      if (this.activeBoss && this.activeBoss.hp > 0) {
        this.lightnings.push({
          x1: cr.x,
          y1: cr.y,
          x2: this.activeBoss.x,
          y2: this.activeBoss.y,
          life: 0.3,
        });
        this._stunBoss(this.activeBoss, 2.5, '💎 SEGEL PECAH! BOS PUSING 2.5d!', true);
      }
    }
  }

  _updateBossAI(b, targetHero, dx, dy, d, spdMult, dt) {
    // Opsi 4: Saat Bos masuk Fase 2 (50% HP), jatuhkan 2 Bola Darah + suntikkan Energi Overdrive!
    if (!b.enraged && b.hp <= b.maxHp * 0.5) {
      b.enraged = true;
      b.windupTimer = 0;
      b.chargeTimer = 0;
      this.shake = 12;
      this.sound.playBossWarn();
      this._spawnBurst(b.x, b.y, '#ef4444', 30);
      this.slashes.push({ x: b.x, y: b.y, angle: 0, arcHalf: Math.PI, radius: 165, color: '#ef4444', life: 0.35, maxLife: 0.35 });
      this.pickups.push(
        { kind: 'heal', x: b.x - 46, y: b.y + 32, val: 42 },
        { kind: 'heal', x: b.x + 46, y: b.y + 32, val: 42 }
      );
      for (const p of this.players) {
        if (!p.downed) {
          p.invulnTimer = Math.max(p.invulnTimer, 0.75);
          if (p.overdriveTimer <= 0) {
            p.fever = Math.min(100, p.fever + 45);
            if (p.fever >= 100) {
              p.fever = 0;
              p.overdriveTimer = 8.0;
            }
          }
        }
      }
      this.addFloatText(b.x, b.y - 52, `🔥 ${b.name} FASE 2! (+2 DARAH & ENERGI OVERDRIVE!)`, '#fde047', 16);
    }

    // 1. Stunned state (from Pillar Crash, Seal Crystal, or Barrel Blast!)
    if (b.stunTimer > 0) {
      b.stunTimer -= dt;
      return;
    }

    // 2. Wind-Up Telegraph before Charge (0.68s red corridor warning line!)
    if (b.windupTimer > 0) {
      b.windupTimer -= dt;
      if (b.windupTimer <= 0) {
        const a = b.windupAngle;
        const cSpd = b.enraged ? 320 : 285;
        b.chargeTimer = 0.44;
        b.chargeVx = Math.cos(a) * cSpd;
        b.chargeVy = Math.sin(a) * cSpd;
        this.sound.playDash?.();
        const fan = b.pattern === 'kael'
          ? [-0.36, -0.18, 0, 0.18, 0.36]
          : (b.enraged ? [-0.34, 0, 0.34] : [-0.24, 0, 0.24]);
        fan.forEach((off) => {
          this.enemyProjectiles.push({
            x: b.x, y: b.y,
            vx: Math.cos(a + off) * 185,
            vy: Math.sin(a + off) * 185,
            radius: 9, dmg: b.atk, color: '#ef4444', life: 2.3,
          });
        });
      }
      return;
    }

    // 3. Active Dash Charge + Stone Pillar Collision Stun Check!
    if (b.chargeTimer > 0) {
      b.chargeTimer -= dt;
      b.x += b.chargeVx * dt;
      b.y += b.chargeVy * dt;
      for (const pil of this.pillars) {
        const pd = dist(b.x, b.y, pil.x, pil.y);
        if (pd <= b.radius + pil.radius + 9) {
          const pushA = Math.atan2(b.y - pil.y, b.x - pil.x);
          b.x = pil.x + Math.cos(pushA) * (b.radius + pil.radius + 6);
          b.y = pil.y + Math.sin(pushA) * (b.radius + pil.radius + 6);
          this._stunBoss(b, 2.5, '💫 TABRAK PILAR! BOS PUSING 2.5d!', true);
          return;
        }
      }
      if (b.chargeTimer <= 0) {
        b.exhaustTimer = 1.5;
        this.addFloatText(b.x, b.y - 44, '😮‍💨 BOS LELAH! SERANG!', '#86efac', 14);
      }
      return;
    }

    // 4. Exhaustion Window ("Bos Lelah" 1.5s: crawls slowly, vulnerable +25% dmg!)
    if (b.exhaustTimer > 0) {
      b.exhaustTimer -= dt;
      b.x += (dx / d) * b.speed * 0.18 * spdMult * dt;
      b.y += (dy / d) * b.speed * 0.18 * spdMult * dt;
      return;
    }

    // Normal slowed Boss pursuit
    b.x += (dx / d) * b.speed * spdMult * dt;
    b.y += (dy / d) * b.speed * spdMult * dt;

    b.actionTimer -= dt * (b.enraged ? 1.2 : 1.0);
    if (b.actionTimer > 0) return;

    b.castStep = (b.castStep || 0) + 1;
    const baseA = Math.atan2(dy, dx);
    const startTelegraphedCharge = (cd = 3.1) => {
      b.actionTimer = cd;
      b.windupMax = 0.68;
      b.windupTimer = 0.68;
      b.windupAngle = baseA;
      this.addFloatText(b.x, b.y - 44, '⚠️ AWAS TERJANGAN!', '#fca5a5', 14);
    };

    if (b.pattern === 'hound') {
      startTelegraphedCharge(3.2);
    } else if (b.pattern === 'kael') {
      startTelegraphedCharge(2.9);
    } else if (b.pattern === 'jailer') {
      if (b.castStep % 2 === 0) {
        startTelegraphedCharge(3.3);
        return;
      }
      b.actionTimer = 3.5;
      b.exhaustTimer = 1.4;
      for (const p of this.players) {
        if (p.downed) continue;
        this.telegraphs.push({
          friendly: false,
          x: p.x + (Math.random() - 0.5) * 40,
          y: p.y + (Math.random() - 0.5) * 40,
          radius: b.enraged ? 74 : 62, timer: 0.98, maxTimer: 0.98, dmg: b.atk, color: '#c084fc',
        });
      }
      if (this.enemies.length < 14) {
        this._spawnZombie('runner', b.x + 45, b.y, this._floorDiffMult(), false);
      }
    } else if (b.pattern === 'korgath') {
      if (b.castStep % 2 === 0) {
        startTelegraphedCharge(3.2);
        return;
      }
      b.actionTimer = 3.4;
      b.exhaustTimer = 1.5;
      const bolts = b.enraged ? 10 : 8;
      for (let k = 0; k < bolts; k++) {
        const a = (k / bolts) * Math.PI * 2;
        this.enemyProjectiles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 172, vy: Math.sin(a) * 172,
          radius: 10, dmg: b.atk, color: '#f97316', life: 2.3,
        });
      }
      this.telegraphs.push({
        friendly: false,
        x: targetHero.x, y: targetHero.y,
        radius: 80, timer: 1.0, maxTimer: 1.0, dmg: Math.round(b.atk * 1.15), color: '#ef4444',
      });
    } else {
      if (b.castStep % 3 === 0) {
        startTelegraphedCharge(3.1);
        return;
      }
      b.actionTimer = 3.2;
      b.exhaustTimer = 1.45;
      const count = b.enraged ? 12 : 8;
      for (let k = 0; k < count; k++) {
        const a = this.time + (k / count) * Math.PI * 2;
        this.enemyProjectiles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 178, vy: Math.sin(a) * 178,
          radius: 9, dmg: b.atk, color: '#facc15', life: 2.5,
        });
      }
      for (let k = 0; k < 2; k++) {
        this.telegraphs.push({
          friendly: false,
          x: targetHero.x + (Math.random() - 0.5) * 170,
          y: targetHero.y + (Math.random() - 0.5) * 170,
          radius: 68, timer: 0.98, maxTimer: 0.98, dmg: b.atk, color: '#fde047',
        });
      }
    }
  }

  _updateTelegraphs(dt) {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      if (!tg.friendly && this.timeStopTimer > 0) continue;
      tg.timer -= dt;
      if (tg.timer <= 0) {
        this._spawnBurst(tg.x, tg.y, tg.color, 16);
        if (tg.friendly) {
          this.sound.playHit();
          for (const e of this.enemies) {
            if (e.hp > 0 && dist(tg.x, tg.y, e.x, e.y) <= tg.radius + e.radius) {
              this._damageEnemy(e, tg.dmg, true, 0, 0, tg.owner || this.player);
            }
          }
        } else {
          if (tg.damagesEnemiesToo) {
            this.shake = 6;
            for (const e of this.enemies) {
              if (e.hp > 0 && dist(tg.x, tg.y, e.x, e.y) <= tg.radius + e.radius) {
                this._damageEnemy(e, tg.enemyDmg || 140, true, 0, 0, this.player);
              }
            }
          }
          for (const p of this.players) {
            if (!p.downed && dist(tg.x, tg.y, p.x, p.y) <= tg.radius + p.radius * 0.6) {
              this._damagePlayer(p, tg.dmg);
            }
          }
        }
        this.telegraphs.splice(i, 1);
      }
    }
  }

  _damageEnemy(e, dmg, isCrit, kx, ky, attacker = this.player, fromSummonOrArc = false) {
    if (e.hp <= 0) return;
    // Vulnerable Boss bonus damage when Stunned (+35%) or Exhausted (+25%)!
    if (e.isBoss && !fromSummonOrArc && ((e.stunTimer || 0) > 0 || (e.exhaustTimer || 0) > 0)) {
      const vulnMult = (e.stunTimer || 0) > 0 ? 1.35 : 1.25;
      dmg = Math.round(dmg * vulnMult);
      isCrit = true;
    }
    e.hp = Math.max(0, e.hp - dmg);
    e.hurtFlash = 0.1;
    const resist = e.knockResist || 0;
    e.vx += kx * (1 - resist);
    e.vy += ky * (1 - resist);

    this.sound.playHit();
    this.addFloatText(
      e.x + (Math.random() - 0.5) * 16,
      e.y - e.radius - 6,
      isCrit ? `${dmg}!` : `${dmg}`,
      isCrit ? '#fde047' : '#ffffff',
      isCrit ? 15 : 12
    );

    const killer = attacker || this.player;

    // ATK Lv.3 Evolution (or Rank-S Thunder Relic): Chain Lightning Arcs!
    if (!fromSummonOrArc && killer && (killer.upgradeStacks?.atk_up || 0) >= 3 && Math.random() < 0.45) {
      let jumps = 0;
      for (const other of this.enemies) {
        if (other !== e && other.hp > 0 && dist(e.x, e.y, other.x, other.y) <= 165) {
          this.lightnings.push({ x1: e.x, y1: e.y, x2: other.x, y2: other.y, life: 0.14 });
          this._damageEnemy(other, Math.max(2, Math.round(dmg * 0.55)), true, 0, 0, killer, true);
          jumps++;
          if (jumps >= 2) break;
        }
      }
    }

    if (e.isBoss) {
      this.cb.onBossUpdate(e.hp > 0 ? e : null);
    }

    if (e.hp <= 0) {
      this.kills += 1;
      if (e.isHuntTarget) {
        this.elitesHunted += 1;
        this.sound.hapticImpact();
        this.addFloatText(e.x, e.y - 44, `👑 JENDERAL ELITE TUMBANG (${this.elitesHunted}/${this.elitesToHunt})!`, '#fde047', 16);
      }

      if (killer && !killer.downed) {
        killer.comboCount += 1;
        killer.comboDecay = 3.6;
        if (killer.overdriveTimer <= 0) {
          const fg = (e.isElite || e.isBoss ? 24 : 7.5) * (killer.feverGainMult || 1);
          killer.fever = Math.min(100, killer.fever + fg);
          if (killer.fever >= 100) {
            killer.fever = 0;
            killer.overdriveTimer = 8.0;
            this.shake = 10;
            this.sound.playUlti();
            this._spawnBurst(killer.x, killer.y, '#fde047', 26);
            this.addFloatText(killer.x, killer.y - 42, '🔥 ECLIPSE OVERDRIVE AKTIF!!', '#fde047', 18);
          }
        }

        if (killer.lifeOnKill > 0) {
          killer.hp = Math.min(killer.maxHp, killer.hp + killer.lifeOnKill);
          killer.killCounter = (killer.killCounter || 0) + 1;
          if ((killer.upgradeStacks?.vamp || 0) >= 3 && killer.killCounter % 8 === 0) {
            this.slashes.push({ x: killer.x, y: killer.y, angle: 0, arcHalf: Math.PI, radius: 130, color: '#ef4444', life: 0.22, maxLife: 0.22 });
            for (const nearE of this.enemies) {
              if (nearE.hp > 0 && dist(killer.x, killer.y, nearE.x, nearE.y) <= 130) {
                this._damageEnemy(nearE, Math.round(dmg * 1.4), true, 0, 0, killer, true);
              }
            }
          }
        }
      }

      this._spawnBurst(e.x, e.y, e.isBoss || e.isElite ? '#fde047' : '#84cc16', e.isBoss ? 28 : e.isElite ? 18 : 10);

      this.pickups.push({ kind: 'xp', x: e.x, y: e.y, val: e.xp, shards: e.shards });
      const coinBase = e.isBoss ? 35 : e.isElite ? 8 : (Math.random() < 0.5 ? 2 : 1);
      this.pickups.push({ kind: 'coin', x: e.x - 12, y: e.y + 6, val: this._coinValue(coinBase) });
      if (Math.random() < 0.09 || e.isBoss) {
        this.pickups.push({ kind: 'heal', x: e.x + 14, y: e.y, val: e.isBoss ? 60 : 24 });
      }

      if (e.isElite) {
        this.sound.hapticImpact();
        if (!this._soulHintShown) {
          this._soulHintShown = true;
          this.addFloatText(e.x, e.y - 60, '◐ INJAK JIWA UNGU = REKRUT PRAJURIT BAYANGAN (14d)!', '#c084fc', 13);
        }
        if (e.affix === 'MOLTEN') {
          this.telegraphs.push({
            friendly: false,
            x: e.x,
            y: e.y,
            radius: 74,
            timer: 0.78,
            maxTimer: 0.78,
            dmg: Math.round(e.atk * 1.15),
            color: '#f97316',
          });
        }
        const shadowMap = {
          brute: { sp: 'shadow_brute', lbl: 'ZIRAH', heavy: true },
          spitter: { sp: 'shadow_spitter', lbl: 'PENYEMBUR', heavy: false },
          runner: { sp: 'shadow_runner', lbl: 'GHOUL', heavy: false },
          walker: { sp: 'shadow_walker', lbl: 'PRAJURIT', heavy: false },
          exploder: { sp: 'shadow_runner', lbl: 'BARA', heavy: false },
        };
        const sm = shadowMap[e.typeId] || shadowMap.walker;
        this.shadowSouls.push({
          x: e.x, y: e.y,
          shadowSprite: sm.sp,
          label: sm.lbl,
          isHeavy: sm.heavy,
          life: 10.0,
        });
        this.pickups.push({ kind: 'chest', x: e.x - 16, y: e.y + 8, shards: 6 });
      }

      if (e.isBoss) {
        this._rollBossRelicDrop(e.x, e.y);
      }

      if (e === this.activeBoss) {
        this.activeBoss = null;
        this.cb.onBossUpdate(null);
      }
    }
  }

  _damageCrate(c, dmg) {
    c.hp -= dmg;
    c.flash = 0.1;
    this.sound.playHit();
    if (c.hp <= 0) {
      this._spawnBurst(c.x, c.y, '#38bdf8', 12);
      this.pickups.push({ kind: 'heal', x: c.x - 10, y: c.y, val: 30 });
      this.pickups.push({ kind: 'coin', x: c.x, y: c.y + 12, val: this._coinValue(3) });
      this.pickups.push({ kind: 'xp', x: c.x + 10, y: c.y, val: 25, shards: 3 });
      this.crates = this.crates.filter((item) => item.hp > 0);
    }
  }

  _damagePlayer(p, rawDmg, attackerEnemy = null) {
    if (!p || p.downed || p.invulnTimer > 0 || p.hp <= 0) return;
    const finalDmg = Math.max(1, Math.round(rawDmg * (1 - p.dmgReduction)));
    p.hp = Math.max(0, p.hp - finalDmg);
    p.invulnTimer = 0.48;
    p.hurtFlash = 0.18;
    if (p === this.player) {
      this.shake = 7;
      this.sound.playPlayerHurt();
    }
    this.addFloatText(p.x, p.y - 26, `-${finalDmg}`, '#ef4444', 15);

    if (attackerEnemy && (p.upgradeStacks?.armor || 0) >= 3) {
      this._damageEnemy(attackerEnemy, finalDmg * 3, true, 0, 0, p, true);
    }

    if (p.hp <= 0) {
      if (this.players.length > 1) {
        p.downed = true;
        p.reviveProgress = 0;
        this.addFloatText(p.x, p.y - 34, `💀 ${p.name} TUMBANG! DEKATI UNTUK REVIVE!`, '#fca5a5', 13);
        const anyAlive = this.players.some((other) => !other.downed && other.hp > 0);
        if (!anyAlive) this._finishStage(false);
      } else {
        this._finishStage(false);
      }
    }
  }

  _updatePickups(dt) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      const collector = this._nearestLivingHero(pk.x, pk.y);
      const d = dist(pk.x, pk.y, collector.x, collector.y);
      if (d < collector.pickupRadius) {
        const pull = 370 * dt;
        const dx = collector.x - pk.x;
        const dy = collector.y - pk.y;
        const l = Math.hypot(dx, dy) || 1;
        pk.x += (dx / l) * pull;
        pk.y += (dy / l) * pull;
      }
      if (d < collector.radius + 18) {
        if (pk.kind === 'xp') {
          this.sound.playGem();
          this._addShards(collector, pk.shards || 0);
          this.gainXp(pk.val, collector);
        } else if (pk.kind === 'coin') {
          this.sound.playGem();
          collector.coins = (collector.coins || 0) + (pk.val || 1);
          if (collector === this.player) this._emitLocalHeroGear();
        } else if (pk.kind === 'heal') {
          this.sound.playGate(true);
          collector.hp = Math.min(collector.maxHp, collector.hp + pk.val);
          this.addFloatText(collector.x, collector.y - 24, `+${pk.val} HP`, '#4ade80', 14);
        } else if (pk.kind === 'chest') {
          this.sound.playLevelUp();
          this._addShards(collector, pk.shards || 6);
          collector.hp = Math.min(collector.maxHp, collector.hp + 30);
          collector.atkMult += 0.1;
          this._spawnBurst(collector.x, collector.y, '#fde047', 16);
          this.addFloatText(collector.x, collector.y - 32, '🎁 JACKPOT PETI: +10% ATK, +30 HP & ◆6!', '#fde047', 14);
        }
        this.pickups.splice(i, 1);
      }
    }
  }

  addFloatText(x, y, text, color = '#fff', size = 13) {
    if (this.floatTexts.length > 45) this.floatTexts.shift();
    this.floatTexts.push({ x, y, text, color, size, life: 0.85, maxLife: 0.85 });
  }

  _spawnBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 160) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 135;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        color,
        size: 3 + Math.floor(Math.random() * 4),
        life: 0.25 + Math.random() * 0.25,
      });
    }
  }

  _updateEffects(dt) {
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }
    for (let i = this.lightnings.length - 1; i >= 0; i--) {
      this.lightnings[i].life -= dt;
      if (this.lightnings[i].life <= 0) this.lightnings.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.y -= 34 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatTexts.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.pings.length - 1; i >= 0; i--) {
      this.pings[i].life -= dt;
      if (this.pings[i].life <= 0) this.pings.splice(i, 1);
    }
    for (let i = this.swings.length - 1; i >= 0; i--) {
      this.swings[i].life -= dt;
      if (this.swings[i].life <= 0) this.swings.splice(i, 1);
    }
    for (let i = this.buffToasts.length - 1; i >= 0; i--) {
      this.buffToasts[i].life -= dt;
      if (this.buffToasts[i].life <= 0) this.buffToasts.splice(i, 1);
    }
  }

  _finishStage(victory) {
    this.running = false;
    this.activeUpgradeChoices = null;
    this.cb.onHideUpgradeBar?.();
    this.input.reset();
    this.cb.onBossUpdate(null);
    const shardsBy = {};
    const levelBy = {};
    const gearBy = {};
    for (const p of this.players) {
      const bonus = victory ? this.stage.rewardShards : Math.floor(p.shards * 0.25);
      shardsBy[p.id] = p.shards + bonus;
      levelBy[p.id] = p.level;
      gearBy[p.id] = this._extractHeroGear(p);
    }
    this._emitLocalHeroGear();
    const bonusShards = victory ? this.stage.rewardShards : Math.floor(this.player.shards * 0.25);
    const res = {
      victory,
      mode: this.mode,
      stageIndex: this.stageIndex,
      stage: this.stage,
      level: this.player.level,
      kills: this.kills,
      wave: this.mode === 'free' ? this.dungeonFloor : this.waveIndex,
      shards: this.player.shards + bonusShards,
      shardsBy,
      levelBy,
      gearBy,
      relicBy: this.relicDrops,
      droppedRelicId: victory ? this.droppedRelicId : (this.mode === 'free' ? this.droppedRelicId : null),
    };
    if (this.isCoop && !this.isNetClient) {
      this.cb.onBroadcastMatchEnd?.(res);
    }
    this.cb.onStageEnd(res);
  }

  _syncHud() {
    if (!this.player) return;
    const coopTag = this.isCoop ? ` [CO-OP ${this.players.length}P]` : '';
    const curRoom = this.rooms[this.currentRoomId] || this.rooms[0];
    const combatNodes = this.rooms.filter((r) => r.kind === 'COMBAT_A' || r.kind === 'COMBAT_B' || r.kind === 'BOSS');
    const totalCombat = Math.max(1, combatNodes.length);
    const clearedCombat = combatNodes.filter((r) => r.state === 'CLEARED').length;

    let phaseTitle = '';
    let objective = '';

    if (this.mode === 'story') {
      phaseTitle = `${this.stage.num} • ${curRoom?.label || 'LABIRIN'} (${clearedCombat}/${totalCombat})${coopTag}`;
    } else {
      phaseTitle = `LANTAI ${this.dungeonFloor} • ${curRoom?.label || 'AULA'} (${clearedCombat}/${totalCombat})${coopTag}`;
    }

    const nextUnvisited = this.rooms.find((r) => (r.kind === 'COMBAT_A' || r.kind === 'COMBAT_B') && r.state === 'UNVISITED');

    if (this.timeStopTimer > 0) {
      objective = `⏳ WAKTU BEKU (${this.timeStopTimer.toFixed(1)}d)! Serang musuh bebas!`;
    } else if (this.floorPortal) {
      objective = `🌀 Masuki Portal Emas di Ruang Bos menuju Lantai ${this.dungeonFloor + 1} (Labirin Makin Panjang)!`;
    } else if (this.activeBoss) {
      if ((this.activeBoss.stunTimer || 0) > 0) {
        objective = `💫 BOS PUSING (${this.activeBoss.stunTimer.toFixed(1)}d)! Serang sekarang (+35% Damage)!`;
      } else if ((this.activeBoss.exhaustTimer || 0) > 0) {
        objective = `😮‍💨 BOS LELAH! Celah aman untuk menyerbu (+25% Damage)!`;
      } else {
        objective = `💀 Pancing terjang Bos ke Pilar Batu atau hancurkan 💎 Segel untuk Stun Bos!`;
      }
    } else if (this.lockedRoomId >= 0) {
      const lr = this.rooms[this.lockedRoomId];
      if (lr?.kind === 'COMBAT_B' && this.missionType === 'DEFEND' && this.soulCore) {
        objective = `💎 Jaga Inti Jiwa: ${Math.ceil(this.soulCore.timer)}d (HP ${this.soulCore.hp}/${this.soulCore.maxHp})`;
      } else if (lr?.kind === 'COMBAT_B' && this.missionType === 'HUNT') {
        objective = `👑 Buru Jenderal Elite: ${this.elitesHunted}/${this.elitesToHunt} • Injak jiwa ungu (◐)!`;
      } else {
        objective = `🔒 Gerbang Terkunci! Bersihkan ${lr?.label || 'ruangan'} (${this.enemies.length + this.waveRemainingToSpawn} musuh)`;
      }
    } else if (this.rooms[1]?.state === 'UNVISITED') {
      objective = '🧭 Maju lewat koridor utara, tembak Gerbang Penguat & masuki Ruang Penjaga!';
    } else if (nextUnvisited) {
      objective = `🧭 Jelajahi labirin menuju ${nextUnvisited.label} (cek Ruang Pusaka di peta)!`;
    } else {
      objective = '💀 Gerbang Segel Terbuka! Masuki Ruang Takhta Bos di ujung utara!';
    }

    this.cb.onHudUpdate({
      player: this.player,
      shards: this.player.shards,
      phaseTitle,
      objective,
      buffs: this.buffToasts.map((b) => b.text),
      isCoop: this.isCoop,
      party: this.isCoop ? this.players.map((p) => ({
        id: p.id,
        name: p.name,
        heroName: p.cfg.name,
        icon: p.cfg.attackIcon,
        hp: Math.ceil(p.hp),
        maxHp: p.maxHp,
        lv: p.level,
        downed: p.downed,
        isSelf: p === this.player,
        hue: p.hue || 0,
      })) : [],
    });
  }

  // ================= RENDERING & CORNER PIXEL MINIMAP =================

  _render() {
    const ctx = this.ctx;
    ctx.fillStyle = '#070510';
    ctx.fillRect(0, 0, this.width, this.height);
    if (!this.player) return;

    ctx.save();
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    ctx.translate(this.width / 2 + shakeX, this.height / 2 + shakeY);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    this._drawDungeonWorld(ctx);

    // Biome Hazards & Pads
    for (const hz of this.hazards) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, hz.radius, 0, Math.PI * 2);
      if (hz.kind === 'poison') {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Floor Rune Spike Traps
    for (const tr of this.traps) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, tr.radius, 0, Math.PI * 2);
      if (tr.state === 'ACTIVE') {
        ctx.fillStyle = 'rgba(220, 38, 38, 0.42)';
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3;
        ctx.stroke();
        // Sharp iron spike triangles
        ctx.fillStyle = '#e2e8f0';
        const pts = [[-14, -8], [14, -8], [0, -18], [-14, 12], [14, 12], [0, 4]];
        for (const [ox, oy] of pts) {
          ctx.beginPath();
          ctx.moveTo(tr.x + ox - 5, tr.y + oy + 6);
          ctx.lineTo(tr.x + ox + 5, tr.y + oy + 6);
          ctx.lineTo(tr.x + ox, tr.y + oy - 9);
          ctx.closePath();
          ctx.fill();
        }
      } else if (tr.state === 'WARN') {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Free Play Next-Floor Golden Portal
    if (this.floorPortal) {
      const fp = this.floorPortal;
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.32)';
      ctx.beginPath();
      ctx.arc(fp.x, fp.y, 42 + Math.sin(this.time * 6) * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.font = '900 12px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`🌀 LANTAI ${this.dungeonFloor + 1}`, fp.x, fp.y + 4);
      ctx.restore();
    }

    // Blood Pact Shrine (in Treasure Room)
    if (this.shrine && !this.shrine.used) {
      const sh = this.shrine;
      ctx.save();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
      ctx.beginPath();
      ctx.arc(sh.x, sh.y, sh.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      if (sh.charge > 0) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, sh.radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sh.charge);
        ctx.stroke();
      }
      ctx.font = '900 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('⛩️ ALTAR DARAH', sh.x, sh.y + 4);
      ctx.restore();
    }

    // Soul Crystal Core (DEFEND Mission!)
    if (this.soulCore) {
      const sc = this.soulCore;
      ctx.save();
      ctx.fillStyle = sc.hurtFlash > 0 ? '#ffffff' : 'rgba(56, 189, 248, 0.32)';
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, sc.radius + Math.sin(this.time * 5) * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(sc.x - 12, sc.y - 12, 24, 24);
      ctx.font = '900 11px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(`💎 INTI JIWA (${Math.ceil(sc.timer)}d)`, sc.x, sc.y - 40);
      ctx.restore();
    }

    // Shadow Soul Extraction Circles
    for (const s of this.shadowSouls) {
      const pulse = 36 + Math.sin(this.time * 8) * 5;
      ctx.save();
      ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e9d5ff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = '900 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText('◐ EKSTRAK!', s.x, s.y + 3);
      ctx.restore();
    }

    // Telegraphs
    for (const tg of this.telegraphs) {
      const prog = 1 - clamp(tg.timer / tg.maxTimer, 0, 1);
      ctx.save();
      ctx.strokeStyle = tg.color;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = tg.friendly ? 'rgba(250, 204, 21, 0.18)' : 'rgba(239, 68, 68, 0.22)';
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, tg.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tg.x, tg.y, tg.radius * prog, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Pickups
    for (const pk of this.pickups) {
      if (pk.kind === 'xp') {
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(pk.x - 4, pk.y - 4, 8, 8);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(pk.x - 2, pk.y - 2, 3, 3);
      } else if (pk.kind === 'coin') {
        const bob = Math.sin(this.time * 7 + pk.x) * 1.5;
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(pk.x, pk.y + bob, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(pk.x, pk.y + bob, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(pk.x - 1, pk.y + bob - 3, 2, 6);
      } else if (pk.kind === 'chest') {
        ctx.fillStyle = '#ca8a04';
        ctx.fillRect(pk.x - 9, pk.y - 7, 18, 14);
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.strokeRect(pk.x - 9, pk.y - 7, 18, 14);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(pk.x - 2, pk.y - 2, 4, 4);
      } else {
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(pk.x - 5, pk.y - 5, 10, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(pk.x - 1, pk.y - 3, 2, 6);
        ctx.fillRect(pk.x - 3, pk.y - 1, 6, 2);
      }
    }

    // Stone Pillars, Mirror Prisms, Crates & Barrels
    for (const pil of this.pillars) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(pil.x - 22, pil.y - 22, 44, 44);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      ctx.strokeRect(pil.x - 22, pil.y - 22, 44, 44);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(pil.x - 12, pil.y - 12, 24, 24);
    }

    for (const pr of this.prisms) {
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    for (const c of this.crates) {
      ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#1e3a8a';
      ctx.fillRect(c.x - 14, c.y - 14, 28, 28);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(c.x - 14, c.y - 14, 28, 28);
    }

    for (const b of this.barrels) {
      ctx.fillStyle = b.flash > 0 ? '#ffffff' : '#dc2626';
      ctx.fillRect(b.x - 12, b.y - 14, 24, 28);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x - 12, b.y - 14, 24, 28);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(b.x - 4, b.y - 4, 8, 8);
    }

    // Tactical Boss Seal Crystals (destroy to stun Boss 2.5s & drop HP!)
    for (const cr of this.bossCrystals) {
      const pulse = Math.sin(this.time * 7) * 3;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.beginPath();
      ctx.arc(cr.x, cr.y, cr.radius + 7 + pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cr.flash > 0 ? '#ffffff' : '#0284c7';
      ctx.beginPath();
      ctx.moveTo(cr.x, cr.y - 22);
      ctx.lineTo(cr.x + 15, cr.y);
      ctx.lineTo(cr.x, cr.y + 22);
      ctx.lineTo(cr.x - 15, cr.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(cr.x, cr.y - 11);
      ctx.lineTo(cr.x + 7, cr.y);
      ctx.lineTo(cr.x, cr.y + 11);
      ctx.lineTo(cr.x - 7, cr.y);
      ctx.closePath();
      ctx.fill();
      if (cr.hp < cr.maxHp) {
        ctx.fillStyle = '#090712';
        ctx.fillRect(cr.x - 18, cr.y - 30, 36, 5);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(cr.x - 17, cr.y - 29, 34 * clamp(cr.hp / cr.maxHp, 0, 1), 3);
      }
      ctx.font = '900 9px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText('💎 STUN BOS', cr.x + 1, cr.y + 33);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText('💎 STUN BOS', cr.x, cr.y + 32);
      ctx.restore();
    }

    // Pedagang Labirin
    for (const m of this.merchants) {
      const near = this.player && dist(this.player.x, this.player.y, m.x, m.y) <= m.radius + 40;
      ctx.save();
      ctx.fillStyle = near ? 'rgba(250, 204, 21, 0.22)' : 'rgba(250, 204, 21, 0.1)';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🧙', m.x, m.y + 8);
      ctx.font = '900 10px "Courier New", monospace';
      ctx.fillStyle = '#000';
      ctx.fillText('🛒 PEDAGANG', m.x + 1, m.y - 29);
      ctx.fillStyle = '#fde047';
      ctx.fillText('🛒 PEDAGANG', m.x, m.y - 30);
      ctx.restore();
    }

    // Allies (Shadows & Fenrir Wolves)
    for (const a of this.allies) {
      const recovering = (a.respawnTimer || 0) > 0;
      ctx.save();
      if (recovering) ctx.globalAlpha = 0.25;
      if (a.isAlpha && !recovering) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 23, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.sprites.draw(ctx, a.sprite, a.x, a.y, recovering ? a.scale * 0.75 : a.scale, a.flipX, a.animTime, false);
      if (!recovering && a.maxHp && a.hp < a.maxHp) {
        const bw = 24;
        ctx.fillStyle = '#090712';
        ctx.fillRect(a.x - bw / 2, a.y - 24, bw, 4);
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(a.x - bw / 2 + 1, a.y - 23, (bw - 2) * clamp(a.hp / a.maxHp, 0, 1), 2);
      }
      ctx.restore();
    }

    // Auto-Aim Target Reticle
    if (this.player && !this.player.downed && this.enemies.length > 0) {
      const aimMax = this.player.cfg.attackType === 'ranged_bow' ? 410 : this.player.cfg.attackRange * 1.7;
      let lockE = null;
      let lockD = aimMax;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = dist(this.player.x, this.player.y, e.x, e.y);
        if (d < lockD) { lockD = d; lockE = e; }
      }
      if (lockE) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(lockE.x, lockE.y + 4, lockE.radius + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Enemies, Mutated Crowned Elites, & 2-Phase Bosses
    const affixColor = { BLITZ: '#38bdf8', FROST: '#7dd3fc', MOLTEN: '#f97316', BERSERK: '#ef4444' };
    const affixBadge = { BLITZ: '⚡', FROST: '❄️', MOLTEN: '🔥', BERSERK: '🩸' };
    for (const e of this.enemies) {
      // Boss Red Dash Corridor Warning Telegraph (0.68s before charging!)
      if (e.isBoss && (e.windupTimer || 0) > 0) {
        const prog = 1 - clamp(e.windupTimer / (e.windupMax || 0.68), 0, 1);
        const dashLen = 250;
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.windupAngle || 0);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.fillRect(0, -e.radius * 0.85, dashLen, e.radius * 1.7);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
        ctx.fillRect(0, -e.radius * 0.85, dashLen * prog, e.radius * 1.7);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 5]);
        ctx.strokeRect(0, -e.radius * 0.85, dashLen, e.radius * 1.7);
        ctx.restore();
      }

      if (e.isElite || e.enraged || (e.isBoss && ((e.stunTimer || 0) > 0 || (e.exhaustTimer || 0) > 0))) {
        ctx.strokeStyle = (e.isBoss && (e.stunTimer || 0) > 0)
          ? '#fde047'
          : (e.isBoss && (e.exhaustTimer || 0) > 0)
            ? '#4ade80'
            : e.enraged ? '#ef4444' : (affixColor[e.affix] || '#fde047');
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.sprites.draw(ctx, e.sprite, e.x, e.y, e.scale, e.flipX, e.animTime, e.hurtFlash > 0);
      if (e.isBoss && (e.stunTimer || 0) > 0) {
        ctx.font = '900 12px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000';
        ctx.fillText(`💫 PUSING (${e.stunTimer.toFixed(1)}d)`, e.x + 1, e.y - e.radius - 13);
        ctx.fillStyle = '#fde047';
        ctx.fillText(`💫 PUSING (${e.stunTimer.toFixed(1)}d)`, e.x, e.y - e.radius - 14);
      } else if (e.isBoss && (e.exhaustTimer || 0) > 0) {
        ctx.font = '900 11px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000';
        ctx.fillText('😮‍💨 LELAH!', e.x + 1, e.y - e.radius - 13);
        ctx.fillStyle = '#86efac';
        ctx.fillText('😮‍💨 LELAH!', e.x, e.y - e.radius - 14);
      } else if (e.isElite) {
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`👑${affixBadge[e.affix] || ''}`, e.x, e.y - e.radius - 14);
      }
      if (!e.isBoss && (e.hp < e.maxHp || e.isElite)) {
        const bw = e.isElite ? 36 : 28;
        ctx.fillStyle = '#090712';
        ctx.fillRect(e.x - bw / 2, e.y - e.radius - 12, bw, 5);
        ctx.fillStyle = e.isElite ? '#fde047' : '#ef4444';
        ctx.fillRect(e.x - bw / 2 + 1, e.y - e.radius - 11, (bw - 2) * clamp(e.hp / e.maxHp, 0, 1), 3);
      }
    }

    // Hero Players & Prominent Co-op Overhead Teammate HP Bars!
    for (const p of this.players) {
      if (p.downed) {
        ctx.save();
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 3;
        ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (p.reviveProgress > 0) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.reviveProgress);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.45;
        this.sprites.draw(ctx, p.cfg.sprite, p.x, p.y, 3.0, p.flipX, 0, false, p.hue || 0);
        ctx.globalAlpha = 1;
        ctx.font = '900 11px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde047';
        ctx.fillText(`REVIVE ${p.name} (${Math.round(p.reviveProgress * 100)}%)`, p.x, p.y - 34);
        ctx.restore();
        continue;
      }

      const blinkSkip = p.invulnTimer > 0 && Math.floor(this.time * 20) % 2 === 0 && p.hurtFlash > 0;
      if (!blinkSkip) {
        if (p.overdriveTimer > 0) {
          ctx.fillStyle = 'rgba(192, 132, 252, 0.28)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 29 + Math.sin(this.time * 16) * 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        this.sprites.draw(ctx, p.cfg.sprite, p.x, p.y, 3.1, p.flipX, p.animTime, p.hurtFlash > 0, p.hue || 0);
      }

      // Prominent Overhead HP Bar & Nameplate in Co-op so teammates clearly see each other's HP!
      if (this.isCoop || this.players.length > 1) {
        this._drawOverheadCoopBar(ctx, p);
      }

      if (p.orbitBlades > 0) {
        const evolvedOrb = (p.upgradeStacks?.orb_blade || 0) >= 3;
        const orbR = evolvedOrb ? 78 : 64;
        for (let i = 0; i < p.orbitBlades; i++) {
          const a = p.orbitAngle + (i / p.orbitBlades) * Math.PI * 2;
          const ox = p.x + Math.cos(a) * orbR;
          const oy = p.y + Math.sin(a) * orbR;
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(a + Math.PI / 2 + this.time * 5);
          const sc = evolvedOrb ? 1.25 : 1.0;
          ctx.scale(sc, sc);
          // Curved Eclipse Scythe / Chakram blade
          ctx.fillStyle = evolvedOrb ? '#ef4444' : '#a855f7';
          ctx.beginPath();
          ctx.arc(0, 0, 11, -1.35, 1.35);
          ctx.quadraticCurveTo(3, 0, 7.5, -8.2);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = evolvedOrb ? '#fde047' : '#f5d0fe';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 11, -1.25, 1.25);
          ctx.stroke();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(0, 0, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Authentic Weapon Swings & Ranged Cast Animations for ALL 8 Heroes
    const weaponGlow = {
      dagger: { outer: '168,85,247', inner: '245,208,254', edge: '#f5d0fe' },
      sword: { outer: '249,115,22', inner: '253,224,71', edge: '#fef08a' },
      hammer: { outer: '56,189,248', inner: '250,204,21', edge: '#e0f2fe' },
      spear: { outer: '56,189,248', inner: '254,240,138', edge: '#ffffff' },
    };
    for (const sw of this.swings) {
      const t = 1 - clamp(sw.life / sw.maxLife, 0, 1);
      const ox = sw.owner ? sw.owner.x : sw.x;
      const oy = sw.owner ? sw.owner.y : sw.y;
      const fade = t > 0.78 ? clamp((1 - t) / 0.22, 0, 1) : 1;
      const sign = sw.dirSign || 1;
      const pal = weaponGlow[sw.weapon] || weaponGlow.sword;

      ctx.save();
      ctx.translate(ox, oy);

      if (sw.weapon === 'bow' || sw.weapon === 'mirror_orb' || sw.weapon === 'dragon_maw' || sw.weapon === 'cosmic_halo') {
        ctx.rotate(sw.angle);
        ctx.globalAlpha = fade;
        this._drawRangedCastVisual(ctx, sw.weapon, t, sw.finisher);
      } else if (sw.weapon === 'spear') {
        const thrustCurve = Math.sin(Math.min(1, t * 1.15) * Math.PI);
        const reach = sw.range * (0.42 + 0.68 * thrustCurve);
        ctx.rotate(sw.angle);
        // Wind-piercing thrust cone + sonic shock rings
        ctx.fillStyle = `rgba(${pal.outer},${0.24 * fade})`;
        ctx.beginPath();
        ctx.moveTo(14, -12);
        ctx.lineTo(reach + 14, 0);
        ctx.lineTo(14, 12);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(255,255,255,${0.65 * fade})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(24 + reach * 0.38, 0, 4, 10 * fade, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = fade;
        ctx.translate(8, 0);
        this._drawWeaponShape(ctx, 'spear', reach, sw.finisher, 1);
      } else {
        // Tapered Crescent Slash Trail (needle-sharp tail -> broad glowing leading blade edge!)
        const arc = Math.min(sw.arcHalf, 2.15) * (sw.weapon === 'dagger' ? 0.92 : 1.0);
        const angAt = (tt) => sw.angle + sign * ((1 - Math.pow(1 - clamp(tt, 0, 1), 2.2)) * 2 - 1) * arc;
        const a1 = angAt(t);
        const a0 = angAt(Math.max(0, t - 0.52));
        const midA = (a0 + a1) * 0.5;
        const outerR = sw.weapon === 'dagger' ? sw.range * 0.88 : sw.range * 0.96;
        const tipInnerR = outerR * (sw.weapon === 'dagger' ? 0.72 : 0.64);
        const midInnerR = outerR * (sw.weapon === 'dagger' ? 0.58 : 0.48);

        // Outer elemental crescent
        ctx.fillStyle = `rgba(${pal.outer},${0.34 * fade})`;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * outerR * 0.94, Math.sin(a0) * outerR * 0.94);
        ctx.quadraticCurveTo(Math.cos(midA) * outerR * 1.08, Math.sin(midA) * outerR * 1.08, Math.cos(a1) * outerR, Math.sin(a1) * outerR);
        ctx.lineTo(Math.cos(a1) * tipInnerR, Math.sin(a1) * tipInnerR);
        ctx.quadraticCurveTo(Math.cos(midA) * midInnerR, Math.sin(midA) * midInnerR, Math.cos(a0) * outerR * 0.94, Math.sin(a0) * outerR * 0.94);
        ctx.closePath();
        ctx.fill();

        // Bright inner core crescent
        ctx.fillStyle = `rgba(${pal.inner},${0.45 * fade})`;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * outerR * 0.95, Math.sin(a0) * outerR * 0.95);
        ctx.quadraticCurveTo(Math.cos(midA) * outerR * 1.03, Math.sin(midA) * outerR * 1.03, Math.cos(a1) * outerR * 0.99, Math.sin(a1) * outerR * 0.99);
        ctx.lineTo(Math.cos(a1) * (outerR * 0.84), Math.sin(a1) * (outerR * 0.84));
        ctx.quadraticCurveTo(Math.cos(midA) * (outerR * 0.76), Math.sin(midA) * (outerR * 0.76), Math.cos(a0) * outerR * 0.95, Math.sin(a0) * outerR * 0.95);
        ctx.closePath();
        ctx.fill();

        // Razor-sharp gleaming outer rim
        ctx.strokeStyle = pal.edge;
        ctx.globalAlpha = 0.85 * fade;
        ctx.lineWidth = sw.finisher ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, a0, a1, sign < 0);
        ctx.stroke();

        // Damian Hammer electric spark crackles along the swing
        if (sw.weapon === 'hammer') {
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          const sx = Math.cos(midA) * (outerR * 0.88);
          const sy = Math.sin(midA) * (outerR * 0.88);
          ctx.moveTo(sx - 7, sy - 5);
          ctx.lineTo(sx + 2, sy + 2);
          ctx.lineTo(sx - 2, sy + 7);
          ctx.lineTo(sx + 8, sy + 10);
          ctx.stroke();
        }

        // Single crisp weapon blade held outside hero's hand (never crosses itself!)
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.rotate(a1);
        ctx.translate(13, 0);
        const bladeLen = sw.weapon === 'dagger' ? Math.min(54, sw.range * 0.68) : sw.range * 0.84;
        this._drawWeaponShape(ctx, sw.weapon, bladeLen, sw.finisher, sign);
        ctx.restore();
      }
      ctx.restore();
    }

    // Chain Lightning Arcs
    for (const lg of this.lightnings) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(lg.x1, lg.y1);
      ctx.lineTo((lg.x1 + lg.x2) / 2 + (Math.random() - 0.5) * 18, (lg.y1 + lg.y2) / 2 + (Math.random() - 0.5) * 18);
      ctx.lineTo(lg.x2, lg.y2);
      ctx.stroke();
    }

    for (const s of this.slashes) {
      const alpha = clamp(s.life / s.maxLife, 0, 1);
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = alpha * 0.6;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 0.82, s.angle - s.arcHalf, s.angle + s.arcHalf);
      ctx.stroke();
      ctx.restore();
    }

    for (const pr of this.projectiles) {
      this._drawProjectile(ctx, pr);
    }
    for (const ep of this.enemyProjectiles) {
      ctx.fillStyle = ep.color;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, ep.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    for (const pt of this.particles) {
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }

    ctx.textAlign = 'center';
    for (const ft of this.floatTexts) {
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.font = `900 ${ft.size}px "Courier New", monospace`;
      ctx.fillStyle = '#000000';
      ctx.fillText(ft.text, ft.x + 1.5, ft.y + 1.5);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // Co-op Ping Beacons in World
    for (const pg of this.pings) {
      const pulse = 18 + Math.sin(this.time * 9) * 6;
      ctx.save();
      ctx.strokeStyle = pg.color || '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pg.x, pg.y, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '900 11px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(`${pg.text} (${pg.name})`, pg.x + 1, pg.y - pulse - 5);
      ctx.fillStyle = pg.color || '#fde047';
      ctx.fillText(`${pg.text} (${pg.name})`, pg.x, pg.y - pulse - 6);
      ctx.restore();
    }

    ctx.restore();

    // Off-screen Downed / Distant Teammate Directional Indicator
    if (this.isCoop && this.players.length > 1) {
      this._drawTeammatePointers(ctx);
    }

    // Chrono Time-Stop Screen Tint (Vael Ultimate!)
    if (this.timeStopTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.08)';
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, this.width - 4, this.height - 4);
      ctx.restore();
    }

    // Live Corner Pixel Minimap!
    this._drawMinimap(ctx);
  }

  _drawRangedCastVisual(ctx, kind, t, finisher) {
    ctx.save();
    if (kind === 'bow') {
      // Mina's Golden-Cyan Spirit Recurve Bow + vibrating bowstring!
      const pull = (1 - t) * 7;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(14, -15);
      ctx.lineTo(11 - pull, 0);
      ctx.lineTo(14, 15);
      ctx.stroke();

      ctx.strokeStyle = finisher ? '#38bdf8' : '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(9, 0, 16, -1.18, 1.18);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(25, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'mirror_orb') {
      // Nyxara's Floating Crystal Mirror Sigil
      ctx.translate(20, 0);
      ctx.rotate(this.time * 6);
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.strokeRect(-7, -7, 14, 14);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(224,242,254,0.75)';
      ctx.fillRect(-5, -5, 10, 10);
    } else if (kind === 'dragon_maw') {
      // Ignis's Emerald Dragon-Claw Flame Burst
      ctx.fillStyle = 'rgba(74,222,128,0.55)';
      ctx.beginPath();
      ctx.moveTo(12, -9);
      ctx.lineTo(28 + (1 - t) * 8, 0);
      ctx.lineTo(12, 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      // Vael's Radiant Celestial Spear Halo
      ctx.translate(19, 0);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 9 + t * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2, -11, 4, 22);
      ctx.fillRect(-8, -2, 18, 4);
    }
    ctx.restore();
  }

  _drawWeaponShape(ctx, weapon, len, finisher, sign = 1) {
    ctx.save();
    if (finisher) {
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 11;
    }
    if (weapon === 'spear') {
      // Garan's Winged Halberd-Spear
      const shaftEnd = Math.max(14, len - 20);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-10, -2, shaftEnd + 10, 4);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(shaftEnd - 10, -2.5, 4, 5);
      // Crimson tassel & twin golden halberd wings
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(shaftEnd - 4, -3);
      ctx.lineTo(shaftEnd - 12, -9);
      ctx.lineTo(shaftEnd - 2, -6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(shaftEnd - 2, -9);
      ctx.lineTo(shaftEnd + 5, 0);
      ctx.lineTo(shaftEnd - 2, 9);
      ctx.lineTo(shaftEnd + 1, 0);
      ctx.closePath();
      ctx.fill();
      // Gleaming diamond silver spearhead
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(shaftEnd, -5.5);
      ctx.lineTo(len + 6, 0);
      ctx.lineTo(shaftEnd, 5.5);
      ctx.lineTo(shaftEnd - 3, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(shaftEnd + 1, -2);
      ctx.lineTo(len + 4, 0);
      ctx.lineTo(shaftEnd + 1, 0.5);
      ctx.closePath();
      ctx.fill();
    } else if (weapon === 'dagger') {
      // Raka's Sleek Curved Shadow Katana / Assassin Sabre (oriented so cutting edge leads the swing!)
      ctx.scale(1, sign);
      const bLen = Math.max(28, len);
      // Pommel ring & dark violet wrapped hilt
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-5, 0, 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#3b0764';
      ctx.fillRect(-3, -2.2, 10, 4.4);
      // Golden Tsuba guard
      ctx.fillStyle = '#facc15';
      ctx.fillRect(7, -5.5, 3, 11);
      // Curved obsidian-violet single-edged blade
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath();
      ctx.moveTo(10, -2.5);
      ctx.quadraticCurveTo(bLen * 0.62, -4.2, bLen + 4, 3.2);
      ctx.quadraticCurveTo(bLen * 0.65, 3.4, 10, 2.8);
      ctx.closePath();
      ctx.fill();
      // Glowing neon-violet & white razor cutting edge on leading side
      ctx.strokeStyle = finisher ? '#fde047' : '#e879f9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, 2.6);
      ctx.quadraticCurveTo(bLen * 0.65, 3.6, bLen + 4, 3.2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(14, 1.4);
      ctx.quadraticCurveTo(bLen * 0.6, 2.1, bLen + 2, 2.6);
      ctx.stroke();
    } else if (weapon === 'hammer') {
      // Damian's Winged Paladin Thunder Warhammer
      const hx = Math.max(20, len * 0.7);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-4, -2.5, hx + 6, 5);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(6, -3, 4, 6);
      ctx.fillRect(hx - 8, -3.5, 5, 7);
      // Heavy bevelled white-steel & gold warhammer head
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(hx - 5, -15);
      ctx.lineTo(hx + 17, -13);
      ctx.lineTo(hx + 17, 13);
      ctx.lineTo(hx - 5, 15);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      // Glowing cyan thunder core rune
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(hx + 3, -9, 6, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(hx + 5, -5, 2.5, 10);
    } else {
      // Kael's Blazing Broad Flame Greatsword
      ctx.scale(1, sign);
      const bLen = Math.max(34, len);
      // Ruby pommel & grip
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(-5, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-3, -2.6, 11, 5.2);
      // Horned golden crossguard
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(7, -10);
      ctx.lineTo(12, -6);
      ctx.lineTo(12, 6);
      ctx.lineTo(7, 10);
      ctx.lineTo(9, 0);
      ctx.closePath();
      ctx.fill();
      // Broad steel & magma greatsword blade
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(11, -5.5);
      ctx.lineTo(bLen - 11, -5);
      ctx.lineTo(bLen + 5, 0);
      ctx.lineTo(bLen - 11, 5);
      ctx.lineTo(11, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Molten fuller core
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(13, -2, Math.max(10, bLen - 25), 4);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(14, -0.9, Math.max(8, bLen - 27), 1.8);
    }
    ctx.restore();
  }

  _projShape(pr) {
    if (pr.shape) return pr.shape;
    const hid = pr.owner?.cfg?.id;
    if (!hid) return 'bolt';
    if (pr.owner.cfg.attackType === 'ranged_bow') return WEAPON_BY_HERO[hid] || 'arrow';
    return MELEE_WAVE_SHAPE[hid] || 'wave';
  }

  _drawProjectile(ctx, pr) {
    const shape = this._projShape(pr);
    const ang = pr.ang !== undefined ? pr.ang : Math.atan2(pr.vy || 0, pr.vx || 1);
    const r = pr.radius || 8;
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(ang);
    if (shape === 'arrow') {
      // Mina's Fletched Spirit Arrow + wind streak
      const L = 13 + r * 0.9;
      ctx.strokeStyle = 'rgba(125,211,252,0.38)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-L - 10, 0);
      ctx.lineTo(-2, 0);
      ctx.stroke();
      // Shaft
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-L + 2, 0);
      ctx.lineTo(L - 4, 0);
      ctx.stroke();
      // Barbed crystal arrowhead
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(L + 6, 0);
      ctx.lineTo(L - 6, -5);
      ctx.lineTo(L - 3, 0);
      ctx.lineTo(L - 6, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Twin angled tail feathers
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.moveTo(-L + 5, 0);
      ctx.lineTo(-L - 1, -4.5);
      ctx.lineTo(-L + 2, -4.5);
      ctx.lineTo(-L + 8, 0);
      ctx.lineTo(-L + 2, 4.5);
      ctx.lineTo(-L - 1, 4.5);
      ctx.closePath();
      ctx.fill();
    } else if (shape === 'crystal') {
      // Nyxara's Multi-Faceted Diamond Mirror Lance
      const L = 11 + r * 0.95;
      ctx.fillStyle = 'rgba(56,189,248,0.28)';
      ctx.beginPath();
      ctx.moveTo(-L * 1.4, 0);
      ctx.lineTo(0, -r * 0.45);
      ctx.lineTo(0, r * 0.45);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.moveTo(L + 3, 0);
      ctx.lineTo(2, -r * 0.72);
      ctx.lineTo(-L * 0.85, 0);
      ctx.lineTo(2, r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(1, -r * 0.3);
      ctx.lineTo(-L * 0.45, 0);
      ctx.lineTo(1, r * 0.3);
      ctx.closePath();
      ctx.fill();
    } else if (shape === 'fireball') {
      // Ignis's Roaring Dragon Fireball
      ctx.fillStyle = 'rgba(22,163,74,0.48)';
      ctx.beginPath();
      ctx.moveTo(-r * 2.9, 0);
      ctx.quadraticCurveTo(-r * 1.1, -r * 1.25, 0, -r * 0.95);
      ctx.arc(0, 0, r * 0.95, -Math.PI / 2, Math.PI / 2);
      ctx.quadraticCurveTo(-r * 1.1, r * 1.25, -r * 2.9, 0);
      ctx.fill();

      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(r * 0.18, 0, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === 'lance') {
      // Vael / Garan Winged Celestial Golden Spear
      const L = 15 + r * 1.05;
      ctx.strokeStyle = 'rgba(253,224,71,0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-L * 1.35, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.fillRect(-L * 0.85, -1.8, L * 1.35, 3.6);
      // Golden cross-wings
      ctx.beginPath();
      ctx.moveTo(L * 0.35, -7);
      ctx.lineTo(L * 0.55, 0);
      ctx.lineTo(L * 0.35, 7);
      ctx.lineTo(L * 0.45, 0);
      ctx.closePath();
      ctx.fill();
      // White-gold piercing spearhead
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(L * 0.45, -4.8);
      ctx.lineTo(L + 10, 0);
      ctx.lineTo(L * 0.45, 4.8);
      ctx.closePath();
      ctx.fill();
    } else if (shape === 'shadow_blade') {
      // Raka's Spinning Shadow Crescent Blade
      ctx.rotate(this.time * 14);
      ctx.fillStyle = '#581c87';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.15, -1.35, 1.35);
      ctx.quadraticCurveTo(r * 0.25, 0, r * 0.8, -r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f5d0fe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.15, -1.25, 1.25);
      ctx.stroke();
    } else if (shape === 'fire_slash' || shape === 'thunder_wave' || shape === 'wave') {
      // Kael's Magma Slash / Damian's Thunder Shock Crescent
      const isThunder = shape === 'thunder_wave';
      const outerCol = isThunder ? '#38bdf8' : (shape === 'fire_slash' ? '#f97316' : pr.color);
      const coreCol = isThunder ? '#fef08a' : '#fde047';
      ctx.fillStyle = outerCol;
      ctx.beginPath();
      ctx.arc(-r * 0.7, 0, r * 1.65, -1.05, 1.05);
      ctx.quadraticCurveTo(r * 0.3, 0, -r * 0.7 + Math.cos(-1.05) * r * 1.65, Math.sin(-1.05) * r * 1.65);
      ctx.fill();
      ctx.strokeStyle = coreCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-r * 0.7, 0, r * 1.62, -0.95, 0.95);
      ctx.stroke();
    } else {
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawOverheadCoopBar(ctx, p) {
    const isSelf = p === this.player;
    const ratio = clamp(p.hp / Math.max(1, p.maxHp), 0, 1);
    const bw = 58;
    const bh = 10;
    const bx = Math.round(p.x - bw / 2);
    const by = Math.round(p.y - 43);

    ctx.save();
    ctx.font = '900 10px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.fillText(p.name, p.x + 1, by - 4);
    ctx.fillStyle = isSelf ? '#fde047' : '#7dd3fc';
    ctx.fillText(p.name, p.x, by - 5);

    // Outer pixel border & missing HP backdrop
    ctx.fillStyle = '#090712';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.strokeStyle = isSelf ? '#fde047' : '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);

    ctx.fillStyle = '#450a0a';
    ctx.fillRect(bx, by, bw, bh);

    // Dynamic HP color (green -> gold -> red)
    let fillCol = isSelf ? '#22c55e' : '#38bdf8';
    if (ratio <= 0.28) fillCol = '#ef4444';
    else if (ratio <= 0.55) fillCol = '#facc15';

    const fillW = Math.round(bw * ratio);
    if (fillW > 0) {
      ctx.fillStyle = fillCol;
      ctx.fillRect(bx, by, fillW, bh);
      // Top highlight shine
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(bx, by, fillW, 2);
    }

    // Segment tick marks (25% / 50% / 75%)
    ctx.fillStyle = 'rgba(9, 7, 18, 0.55)';
    for (let s = 1; s <= 3; s++) {
      ctx.fillRect(bx + Math.round((bw * s) / 4), by, 1, bh);
    }

    // Exact HP numbers inside bar
    ctx.font = '900 8px "Courier New", monospace';
    ctx.fillStyle = '#000000';
    ctx.fillText(`${Math.ceil(p.hp)}/${p.maxHp}`, p.x + 1, by + 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${Math.ceil(p.hp)}/${p.maxHp}`, p.x, by + 7.5);
    ctx.restore();
  }

  _drawDungeonWorld(ctx) {
    const th = this.stage.theme;
    const tile = 56;
    const viewW = (this.width / this.camera.zoom) * 0.58 + 120;
    const viewH = (this.height / this.camera.zoom) * 0.58 + 120;
    const vx0 = this.camera.x - viewW;
    const vx1 = this.camera.x + viewW;
    const vy0 = this.camera.y - viewH;
    const vy1 = this.camera.y + viewH;

    const drawTiledRect = (rx1, ry1, rx2, ry2, darker = false) => {
      if (rx2 < vx0 || rx1 > vx1 || ry2 < vy0 || ry1 > vy1) return;
      const x0 = Math.max(rx1, Math.floor(vx0 / tile) * tile);
      const x1 = Math.min(rx2, Math.ceil(vx1 / tile) * tile);
      const y0 = Math.max(ry1, Math.floor(vy0 / tile) * tile);
      const y1 = Math.min(ry2, Math.ceil(vy1 / tile) * tile);

      ctx.save();
      ctx.beginPath();
      ctx.rect(rx1, ry1, rx2 - rx1, ry2 - ry1);
      ctx.clip();

      for (let y = y0; y < y1; y += tile) {
        for (let x = x0; x < x1; x += tile) {
          const tx = Math.floor(x / tile) * tile;
          const ty = Math.floor(y / tile) * tile;
          const checker = ((Math.floor(tx / tile) + Math.floor(ty / tile)) & 1) === 0;
          ctx.fillStyle = checker ? th.floorA : th.floorB;
          ctx.fillRect(tx, ty, tile, tile);
        }
      }
      if (darker) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
        ctx.fillRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
      }
      ctx.restore();
    };

    // 1. Stone Wall Outer Backing (gives thick Soul-Knight 3D dungeon wall silhouette!)
    ctx.fillStyle = th.wall;
    for (const c of this.corridors) {
      ctx.fillRect(c.x1 - 12, c.y1 - 12, c.x2 - c.x1 + 24, c.y2 - c.y1 + 24);
    }
    for (const r of this.rooms) {
      ctx.fillRect(r.x1 - 14, r.y1 - 14, r.w + 28, r.h + 28);
    }

    // Accent trim outline
    ctx.strokeStyle = th.accent;
    ctx.lineWidth = 2.5;
    for (const c of this.corridors) {
      ctx.strokeRect(c.x1 - 12, c.y1 - 12, c.x2 - c.x1 + 24, c.y2 - c.y1 + 24);
    }
    for (const r of this.rooms) {
      ctx.strokeRect(r.x1 - 14, r.y1 - 14, r.w + 28, r.h + 28);
    }

    // 2. Floor Tiles for Corridors & Rooms (drawn seamlessly over wall backing so doorways stay open!)
    for (const c of this.corridors) {
      drawTiledRect(c.x1, c.y1, c.x2, c.y2, true);
    }
    for (const r of this.rooms) {
      drawTiledRect(r.x1, r.y1, r.x2, r.y2, false);

      // Subtle room emblem & label on floor
      ctx.save();
      ctx.strokeStyle = r.kind === 'BOSS'
        ? 'rgba(239, 68, 68, 0.25)'
        : r.kind === 'TREASURE'
          ? 'rgba(250, 204, 21, 0.25)'
          : 'rgba(192, 132, 252, 0.15)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.cx, r.cy, Math.min(r.w, r.h) * 0.24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = '900 12px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.fillText(r.label, r.cx, r.y1 + 26);
      ctx.restore();
    }

    // 3. Corridor Dual Power-Gates (Shootable Buff Panels!)
    ctx.textAlign = 'center';
    for (const row of this.gateRows) {
      if (row.triggered) continue;
      for (const g of [row.left, row.right]) {
        const pos = g.val >= 0;
        const w = g.x2 - g.x1;
        const cx = (g.x1 + g.x2) / 2;
        ctx.fillStyle = g.flash > 0
          ? 'rgba(255, 255, 255, 0.72)'
          : pos ? 'rgba(34, 197, 94, 0.34)' : 'rgba(239, 68, 68, 0.38)';
        ctx.fillRect(g.x1, row.y - 22, w, 44);
        ctx.strokeStyle = pos ? '#4ade80' : '#f87171';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(g.x1, row.y - 22, w, 44);

        ctx.font = '900 10px "Courier New", monospace';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(g.label, cx, row.y - 5);
        ctx.font = '900 15px "Courier New", monospace';
        ctx.fillStyle = pos ? '#86efac' : '#fca5a5';
        const suffix = ['atk', 'aspd', 'crit', 'xp'].includes(g.kind) ? '%' : '';
        ctx.fillText(`${g.val >= 0 ? '+' : ''}${g.val}${suffix}`, cx, row.y + 14);
      }
    }

    // 4. Soul Knight Locking Iron Gate Bars!
    // Drawn across doorways of any LOCKED combat room, AND across Boss Gate before Pre-Boss Room is cleared!
    for (const c of this.corridors) {
      const rFrom = this.rooms[c.from];
      const rTo = this.rooms[c.to];
      if (!rFrom || !rTo) continue;
      const isBossSeal = c.bossGate && rFrom.state !== 'CLEARED';
      const lockedRoom = this.lockedRoomId >= 0 ? this.rooms[this.lockedRoomId] : null;
      const touchesLocked = lockedRoom && (c.from === lockedRoom.id || c.to === lockedRoom.id);

      if (!isBossSeal && !touchesLocked) continue;

      ctx.save();
      const gateColor = isBossSeal ? '#facc15' : '#ef4444';
      if (c.orient === 'V') {
        const northR = rFrom.cy < rTo.cy ? rFrom : rTo;
        const southR = rFrom.cy < rTo.cy ? rTo : rFrom;
        const gy = touchesLocked
          ? (lockedRoom.id === northR.id ? northR.y2 - 4 : southR.y1 + 4)
          : southR.y1 - 6;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(c.x1, gy - 8, c.x2 - c.x1, 16);
        ctx.strokeStyle = gateColor;
        ctx.lineWidth = 3;
        ctx.strokeRect(c.x1, gy - 8, c.x2 - c.x1, 16);
        // Iron bars
        ctx.fillStyle = '#cbd5e1';
        for (let bx = c.x1 + 14; bx < c.x2 - 8; bx += 22) {
          ctx.fillRect(bx, gy - 10, 6, 20);
        }
      } else {
        const westR = rFrom.cx < rTo.cx ? rFrom : rTo;
        const eastR = rFrom.cx < rTo.cx ? rTo : rFrom;
        const gx = touchesLocked
          ? (lockedRoom.id === eastR.id ? eastR.x1 + 4 : westR.x2 - 4)
          : (c.x1 + c.x2) / 2;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(gx - 8, c.y1, 16, c.y2 - c.y1);
        ctx.strokeStyle = gateColor;
        ctx.lineWidth = 3;
        ctx.strokeRect(gx - 8, c.y1, 16, c.y2 - c.y1);
        ctx.fillStyle = '#cbd5e1';
        for (let by = c.y1 + 14; by < c.y2 - 8; by += 22) {
          ctx.fillRect(gx - 10, by, 20, 6);
        }
      }
      ctx.restore();
    }
  }

  _drawMinimap(ctx) {
    if (!this.rooms.length || !this.player) return;
    const isCompact = this.width < 600 || this.height < 520;
    const isLandscapeShort = this.height < 520 && this.width > this.height;
    const mapW = isLandscapeShort ? 78 : isCompact ? 88 : 112;
    const mapH = isLandscapeShort ? 64 : isCompact ? 76 : 96;
    const mx = this.width - mapW - 10;
    const my = isLandscapeShort
      ? 54
      : clamp(this.height * 0.3, 150, Math.max(150, this.height - 215 - mapH));

    // Compute world bounding box of dungeon
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const r of this.rooms) {
      minX = Math.min(minX, r.x1);
      maxX = Math.max(maxX, r.x2);
      minY = Math.min(minY, r.y1);
      maxY = Math.max(maxY, r.y2);
    }
    const pad = 10;
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const scale = Math.min((mapW - pad * 2) / spanX, (mapH - pad * 2) / spanY);
    const offX = mx + (mapW - spanX * scale) / 2 - minX * scale;
    const offY = my + (mapH - spanY * scale) / 2 - minY * scale;

    ctx.save();
    ctx.fillStyle = 'rgba(9, 7, 18, 0.8)';
    ctx.fillRect(mx, my, mapW, mapH);
    ctx.strokeStyle = '#6d4aff';
    ctx.lineWidth = 2;
    ctx.strokeRect(mx, my, mapW, mapH);

    // Corridors between discovered rooms
    ctx.fillStyle = '#475569';
    for (const c of this.corridors) {
      if (!this.rooms[c.from]?.discovered && !this.rooms[c.to]?.discovered) continue;
      ctx.fillRect(
        offX + c.x1 * scale,
        offY + c.y1 * scale,
        Math.max(2, (c.x2 - c.x1) * scale),
        Math.max(2, (c.y2 - c.y1) * scale)
      );
    }

    // Rooms
    for (const r of this.rooms) {
      if (!r.discovered) continue;
      const rx = offX + r.x1 * scale;
      const ry = offY + r.y1 * scale;
      const rw = Math.max(6, r.w * scale);
      const rh = Math.max(6, r.h * scale);

      if (r.state === 'LOCKED') ctx.fillStyle = '#ef4444';
      else if (r.kind === 'TREASURE') ctx.fillStyle = '#ca8a04';
      else if (r.kind === 'BOSS') ctx.fillStyle = r.state === 'CLEARED' ? '#16a34a' : '#991b1b';
      else if (r.state === 'CLEARED') ctx.fillStyle = '#15803d';
      else ctx.fillStyle = '#334155';

      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = r.id === this.currentRoomId ? '#fde047' : '#cbd5e1';
      ctx.lineWidth = r.id === this.currentRoomId ? 1.8 : 0.8;
      ctx.strokeRect(rx, ry, rw, rh);
    }

    // Player & Co-op Teammates dots on Minimap
    for (const p of this.players) {
      const px = clamp(offX + p.x * scale, mx + 3, mx + mapW - 3);
      const py = clamp(offY + p.y * scale, my + 3, my + mapH - 3);
      ctx.fillStyle = p === this.player ? '#fde047' : '#38bdf8';
      ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
    }

    ctx.font = '900 8px "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c084fc';
    ctx.fillText('PETA', mx + 4, my + 9);
    ctx.restore();
  }

  _drawTeammatePointers(ctx) {
    const cx = this.width / 2;
    const cy = this.height / 2;
    for (const p of this.players) {
      if (p === this.player) continue;
      const sx = cx + (p.x - this.camera.x) * this.camera.zoom;
      const sy = cy + (p.y - this.camera.y) * this.camera.zoom;
      const inView = sx >= 24 && sx <= this.width - 24 && sy >= 90 && sy <= this.height - 90;
      if (inView && !p.downed) continue;

      const ang = Math.atan2(sy - cy, sx - cx);
      const px = clamp(cx + Math.cos(ang) * (this.width * 0.42), 34, this.width - 34);
      const py = clamp(cy + Math.sin(ang) * (this.height * 0.34), 68, Math.max(88, this.height - 140));
      const dMeters = Math.round(dist(this.player.x, this.player.y, p.x, p.y) / 16);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = p.downed ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.rotate(-ang);
      ctx.font = '900 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      const lbl = p.downed ? `💀 ${p.name} (${dMeters}m)` : `${p.name} ${dMeters}m`;
      ctx.fillText(lbl, 1, -11);
      ctx.fillStyle = p.downed ? '#fde047' : '#bae6fd';
      ctx.fillText(lbl, 0, -12);
      ctx.restore();
    }
  }
}

