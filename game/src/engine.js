import { HEROES, ZOMBIE_TYPES, BOSSES, UPGRADES, STAGES, calcXpRequired } from './data.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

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
    this.upgrading = false; // Always false during live combat now (non-disruptive level-ups!)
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
    this.phase = 'BREACH';

    this.arenaHalf = 680;
    this.bridgeHalfW = 175;
    this.bridgeLength = 1950;

    this.time = 0;
    this.lastFrameTs = 0;
    this.shake = 0;
    this.hitStopTimer = 0;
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
    this.shrine = null;
    this.soulCore = null;
    this.shadowSouls = [];
    this.lightnings = [];
    this.slashes = [];
    this.telegraphs = [];
    this.floatTexts = [];
    this.particles = [];
    this.gateRows = [];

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
    this.appliedBuffLabels = [];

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
    this.camera.zoom = clamp(shortSide / 430, 0.82, 1.38);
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
      x: (offsetIndex - 0.5) * 38,
      y: -60,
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
      critChance: heroCfg.id === 'raka' ? 0.15 : 0.08,
      critMult: 1.75,
      cdr: 0,
      dashCdr: 0,
      dmgReduction: heroCfg.id === 'garan' ? 0.12 : 0,
      hpRegen: 0.5,
      lifeOnKill: 0,
      killCounter: 0,
      pickupRadius: 115,
      orbitBlades: 0,
      orbitAngle: 0,
      summonDmgMult: 1,
      upgradeStacks: {},

      // Combo & Eclipse Overdrive Fever
      comboStep: 0,
      comboWindow: 0,
      comboCount: 0,
      comboDecay: 0,
      fever: 0,
      overdriveTimer: 0,
      hasteTimer: 0,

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

  startRun({ mode, stageIndex, heroId, shopLevels, coop = null }) {
    this.mode = mode;
    this.stageIndex = clamp(stageIndex, 0, STAGES.length - 1);
    this.stage = STAGES[this.stageIndex];
    this.missionType = mode === 'story' ? (this.stage.missionType || 'RAID') : 'RAID';
    this.biome = this.stage.biome || 'obsidian';

    this.isCoop = !!coop;
    this.isNetClient = !!(coop && !coop.isHost);
    this.selfPlayerId = coop ? coop.selfId : 'local';

    const startLevel = (mode === 'story' && this.stageIndex === 0) ? 0 : 1;

    if (this.isCoop && Array.isArray(coop.roster) && coop.roster.length > 0) {
      this.players = coop.roster.map((r, idx) =>
        this._createHeroEntity(r.id, r.name, r.heroId, shopLevels, startLevel, idx)
      );
      this.player = this.players.find((p) => p.id === this.selfPlayerId) || this.players[0];
    } else {
      const soloHero = this._createHeroEntity('local', HEROES[heroId]?.name || 'RAKA', heroId, shopLevels, startLevel, 0.5);
      soloHero.x = 0;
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
    this.shrine = null;
    this.soulCore = null;
    this.shadowSouls = [];
    this.lightnings = [];
    this.slashes = [];
    this.telegraphs = [];
    this.floatTexts = [];
    this.particles = [];
    this.appliedBuffLabels = [];

    this.pendingLevelUps = 0;
    this.activeUpgradeChoices = null;
    this.upgradeAutoTimer = 0;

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
    this.time = 0;
    this.netSnapTimer = 0;
    this.netInputTimer = 0;

    // FRENZY & HUNT jump quicker into Arena (short 2-gate power boost bridge) so variety hits fast!
    if (this.missionType === 'FRENZY') {
      this._enterArenaPhase();
    } else {
      this.bridgeLength = (this.missionType === 'HUNT' || this.missionType === 'DEFEND') ? 1080 : 1950;
      this._setupBreachPhase();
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
    const upg = UPGRADES.find((u) => u.id === upgradeId);
    if (p && upg) {
      this._applyUpgradeToHero(p, upg);
      p.invulnTimer = Math.max(p.invulnTimer, 0.7);
      this.addFloatText(p.x, p.y - 30, `${p.name}: ${upg.icon}`, '#fde047', 13);
    }
  }

  _coopHpMult() {
    return 1 + Math.max(0, this.players.length - 1) * 0.55;
  }

  _setupBreachPhase() {
    this.phase = 'BREACH';
    this.players.forEach((p, idx) => {
      p.x = this.players.length === 1 ? 0 : (idx - (this.players.length - 1) / 2) * 44;
      p.y = -40;
      p.facingX = 0;
      p.facingY = -1;
    });

    const fullSpecs = [
      {
        y: -430,
        left:  { kind: 'atk', val: 16, step: 3, label: 'ATK' },
        right: { kind: 'atk', val: -10, step: 5, label: 'ATK (Tembak!)' },
      },
      {
        y: -860,
        left:  { kind: 'wolf', val: 1, step: 0, label: 'SERIGALA BAYANGAN' },
        right: { kind: 'orb',  val: 1, step: 0, label: 'BILAH ORBIT' },
      },
      {
        y: -1290,
        left:  { kind: 'hp',   val: 40, step: 5, label: 'MAX HP' },
        right: { kind: 'aspd', val: -10, step: 6, label: 'KECEPATAN SERANG' },
      },
      {
        y: -1710,
        left:  { kind: 'crit', val: 18, step: 3, label: 'CRIT %' },
        right: { kind: 'xp',   val: 25, step: 4, label: 'BONUS XP %' },
      },
    ];

    const activeSpecs = this.bridgeLength < 1300 ? fullSpecs.slice(0, 2) : fullSpecs;
    this.gateRows = activeSpecs.map((row) => ({
      y: row.y,
      triggered: false,
      left: { ...row.left, x1: -this.bridgeHalfW + 8, x2: -4, flash: 0 },
      right: { ...row.right, x1: 4, x2: this.bridgeHalfW - 8, flash: 0 },
    }));

    if (!this.isNetClient) {
      const guardSpots = [
        [-60, -260], [65, -300],
        [-75, -620], [0, -660], [80, -630],
        [-55, -1050], [65, -1080], [0, -1130],
        [-85, -1480], [85, -1480], [0, -1540],
      ].filter(([, gy]) => gy > -this.bridgeLength + 120);
      guardSpots.forEach(([gx, gy], idx) => {
        const zType = idx > 5 ? 'runner' : 'walker';
        this._spawnZombie(zType, gx, gy, 0.85, idx === 4);
      });
    }
  }

  _enterArenaPhase() {
    this.phase = 'ARENA';
    this.enemies = [];
    this.enemyProjectiles = [];
    this.projectiles = [];
    this.pickups = [];
    this.telegraphs = [];
    this.shadowSouls = [];

    this.players.forEach((p, idx) => {
      const ang = (idx / Math.max(1, this.players.length)) * Math.PI * 2;
      const spawnOffset = this.missionType === 'DEFEND' ? 82 : 46;
      p.x = this.players.length === 1 ? 0 : Math.cos(ang) * spawnOffset;
      p.y = (this.missionType === 'DEFEND' ? 95 : 60) + (this.players.length === 1 ? 0 : Math.sin(ang) * 40);
      p.invulnTimer = 1.1;
      if (p.downed) {
        p.downed = false;
        p.hp = Math.round(p.maxHp * 0.5);
      }
    });

    this.allies.forEach((a, i) => {
      const owner = a.owner || this.player;
      const ang = (i / Math.max(1, this.allies.length)) * Math.PI * 2;
      a.x = owner.x + Math.cos(ang) * 55;
      a.y = owner.y + Math.sin(ang) * 55;
    });

    // 1. Tactical Stone Pillars & Season Biome Static Layout
    this._initStaticArenaLayout();

    // 2. Destructible Soul Chests
    this.crates = [
      [-430, -380], [430, -380], [-430, 380], [430, 380],
    ].map(([cx, cy]) => ({ x: cx, y: cy, hp: 32, maxHp: 32, radius: 18, flash: 0 }));

    // 3. Explosive Crimson Barrels!
    this.barrels = [];
    const barrelSpots = this.missionType === 'FRENZY'
      ? [[-180, -120], [180, -120], [-180, 140], [180, 140], [0, -320], [0, 320], [-360, 0], [360, 0]]
      : [[-190, 0], [190, 0], [0, -210], [0, 220]];
    barrelSpots.forEach(([bx, by]) => {
      this.barrels.push({ x: bx, y: by, hp: 18, radius: 16, flash: 0 });
    });

    // 4. Blood Pact Shrine (Risk-Reward Altar!)
    this.shrine = {
      x: this.missionType === 'DEFEND' ? 310 : 0,
      y: this.missionType === 'DEFEND' ? 0 : -340,
      radius: 44,
      charge: 0,
      used: false,
    };

    // 6. Mission-Specific Arena Initialization
    this.soulCore = null;
    if (this.missionType === 'DEFEND') {
      const coreHp = Math.round(850 * (this.stage.diffScale || 1));
      this.soulCore = { x: 0, y: 0, radius: 30, hp: coreHp, maxHp: coreHp, timer: 32.0, hurtFlash: 0 };
      this.waveRemainingToSpawn = 999; // spawns continuously while timer > 0
      this.currentWaveMix = this.stage.waves[1]?.mix || ['walker', 'runner'];
      this.spawnTimer = 0.4;
      this.addFloatText(0, -50, '💎 LINDUNGI KRISTAL JIWA (32 DETIK)!', '#38bdf8', 17);
    } else if (this.missionType === 'HUNT') {
      this.elitesToHunt = 3;
      this.elitesHunted = 0;
      const eliteSpots = [[-420, -390], [420, -390], [0, -470]];
      const eliteTypes = ['brute', 'spitter', 'runner'];
      if (!this.isNetClient) {
        eliteSpots.forEach(([ex, ey], i) => {
          this._spawnZombie(eliteTypes[i], ex, ey, 1.35, true, true);
          // Escort pack
          this._spawnZombie('walker', ex + 38, ey + 25, 1.0, false);
          this._spawnZombie('runner', ex - 38, ey + 25, 1.0, false);
        });
      }
      this.waveRemainingToSpawn = 10;
      this.currentWaveMix = this.stage.waves[0]?.mix || ['walker', 'runner'];
      this.spawnTimer = 1.0;
      this.addFloatText(0, -40, '👑 BURU 3 JENDERAL ELITE & EKSTRAK BAYANGANNYA!', '#fde047', 16);
    } else {
      this.addFloatText(0, 0, this.missionType === 'FRENZY' ? '🔥 BADAI HORDE & TONG PELEDAK!' : '⚔️ MEMASUKI ARENA DUNGEON!', '#fde047', 18);
      this._startNextWave();
    }
    this.sound.playSkill();
  }

  _startNextWave() {
    if (this.mode === 'story') {
      const waves = this.stage.waves;
      if (this.waveIndex < waves.length) {
        const w = waves[this.waveIndex];
        const frenzyMult = this.missionType === 'FRENZY' ? 1.85 : 1.0;
        this.waveRemainingToSpawn = Math.round(w.count * frenzyMult * (1 + (this.players.length - 1) * 0.35));
        this.currentWaveMix = w.mix;
        this.spawnTimer = 0.25;
        this.waveIndex++;
        // Guarantee 1 Crowned Elite per wave for thrilling Shadow Extraction!
        if (!this.isNetClient) {
          this._spawnPerimeterZombie(true);
        }
        this.addFloatText(this.player.x, this.player.y - 36, `GELOMBANG ZOMBIE ${this.waveIndex}/${waves.length}`, '#38bdf8', 16);
      } else if (!this.bossSpawned) {
        this._spawnStageBoss(this.stage.bossId, 1.0);
      }
    } else {
      this.waveIndex++;
      this.waveRemainingToSpawn = Math.round((12 + this.waveIndex * 4) * (1 + (this.players.length - 1) * 0.35));
      const allTypes = ['walker', 'runner'];
      if (this.waveIndex >= 2) allTypes.push('spitter', 'brute');
      if (this.waveIndex >= 3) allTypes.push('exploder');
      this.currentWaveMix = allTypes;
      this.spawnTimer = 0.25;
      if (!this.isNetClient) this._spawnPerimeterZombie(true);
      this.addFloatText(this.player.x, this.player.y - 36, `WAVE ${this.waveIndex}`, '#38bdf8', 16);

      if (this.waveIndex % 3 === 0) {
        const bossKeys = Object.keys(BOSSES);
        const bKey = bossKeys[(Math.floor(this.waveIndex / 3) - 1 + this.stageIndex) % bossKeys.length];
        const scaleMult = 0.85 + this.waveIndex * 0.18;
        this._spawnStageBoss(bKey, scaleMult);
      }
    }
    this._syncHud();
  }

  _spawnZombie(typeId, x, y, waveScale = 1, isElite = false, isHuntTarget = false) {
    const cfg = ZOMBIE_TYPES[typeId] || ZOMBIE_TYPES.walker;
    const frenzyHpMod = (this.missionType === 'FRENZY' && !isElite) ? 0.65 : 1.0;
    const eliteMult = isElite ? 2.6 : 1.0;
    const diff = (this.stage.diffScale || 1) * waveScale;
    const hpMult = diff * this._coopHpMult() * frenzyHpMod * eliteMult;

    this.enemies.push({
      uid: 'e_' + Math.random().toString(36).slice(2, 8),
      isBoss: false,
      isElite,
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
      maxHp: Math.max(12, Math.round(cfg.hp * hpMult)),
      hp: Math.max(12, Math.round(cfg.hp * hpMult)),
      atk: Math.round(cfg.atk * Math.sqrt(diff) * (isElite ? 1.25 : 1)),
      speed: cfg.speed * (1 + Math.min(0.4, (diff - 1) * 0.1)) * (isElite ? 1.12 : 1),
      xp: Math.round(cfg.xp * (1 + (diff - 1) * 0.35) * (isElite ? 2.8 : 1)),
      shards: cfg.shards * (isElite ? 4 : 1),
      knockResist: isElite ? 0.55 : (cfg.knockResist || 0),
      ranged: !!cfg.ranged,
      explodes: !!cfg.explodes,
      shootTimer: 1.4 + Math.random() * 1.4,
      fuseTimer: 0,
      fusing: false,
      slowTimer: 0,
      hurtFlash: 0,
      flipX: false,
      animTime: Math.random() * 5,
    });
  }

  _spawnStageBoss(bossId, extraMult = 1) {
    const cfg = BOSSES[bossId] || BOSSES.boss_hound;
    this.bossSpawned = true;
    this.sound.playBossWarn();

    const diff = (this.stage.diffScale || 1) * extraMult;
    const hpMult = diff * this._coopHpMult();
    const ang = Math.random() * Math.PI * 2;
    const bx = clamp(this.player.x + Math.cos(ang) * 330, -this.arenaHalf + 90, this.arenaHalf - 90);
    const by = clamp(this.player.y + Math.sin(ang) * 330, -this.arenaHalf + 90, this.arenaHalf - 90);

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
      atk: Math.round(cfg.atk * Math.sqrt(diff)),
      speed: cfg.speed,
      xp: Math.round(cfg.xp * (1 + (diff - 1) * 0.3)),
      shards: cfg.shards,
      knockResist: 0.85,
      actionTimer: 2.0,
      chargeTimer: 0,
      chargeVx: 0,
      chargeVy: 0,
      slowTimer: 0,
      hurtFlash: 0,
      flipX: false,
      animTime: 0,
    };
    this.enemies.push(boss);
    this.activeBoss = boss;
    this.shake = 10;
    this.addFloatText(bx, by - 45, `⚠️ ${cfg.name}!`, '#ef4444', 18);
    this.cb.onBossUpdate(boss);
    this._syncHud();
  }

  spawnPermanentWolf(owner = this.player, isAlpha = false) {
    if (this.allies.length >= 8) this.allies.shift();
    this.allies.push({
      owner,
      kind: 'fenrir',
      sprite: 'fenrir',
      isAlpha,
      x: owner.x + (Math.random() - 0.5) * 50,
      y: owner.y + (Math.random() - 0.5) * 50,
      radius: isAlpha ? 18 : 14,
      scale: isAlpha ? 3.7 : 2.7,
      speed: isAlpha ? 275 : 245,
      dmgFactor: isAlpha ? 1.35 : 0.75,
      atkTimer: 0,
      permanent: true,
      life: 999999,
      flipX: false,
      animTime: 0,
    });
    this.addFloatText(owner.x, owner.y - 30, isAlpha ? '🌟 ALPHA FENRIR BANGKIT!' : '🐺 FENRIR BANGKIT!', '#c084fc', 15);
  }

  _spawnExtractedShadow(owner, shadowSprite, isHeavy = false) {
    if (this.allies.length >= 8) {
      const idx = this.allies.findIndex((a) => !a.isAlpha);
      if (idx >= 0) this.allies.splice(idx, 1);
    }
    this.allies.push({
      owner,
      kind: 'extracted_shadow',
      sprite: shadowSprite,
      isAlpha: false,
      x: owner.x + (Math.random() - 0.5) * 34,
      y: owner.y + (Math.random() - 0.5) * 34,
      radius: isHeavy ? 18 : 14,
      scale: isHeavy ? 3.3 : 2.8,
      speed: isHeavy ? 195 : 240,
      dmgFactor: isHeavy ? 1.2 : 0.85,
      atkTimer: 0,
      permanent: false,
      life: 32,
      flipX: false,
      animTime: 0,
    });
  }

  _applyUpgradeToHero(p, upg) {
    p.upgradeStacks[upg.id] = (p.upgradeStacks[upg.id] || 0) + 1;
    upg.apply(p, this);
    const stack = p.upgradeStacks[upg.id];
    if (stack === 3 && upg.evolveTitle) {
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
    this.appliedBuffLabels.push(label);
    this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
    this.sound.playSkill();

    if (isAuto) {
      this.addFloatText(this.player.x, this.player.y - 30, `⚡ AUTO: ${label}`, '#38bdf8', 14);
    }

    if (this.isNetClient) {
      this.cb.onSendUpgradeChoice?.(upg.id);
    }

    if (this.pendingLevelUps > 0) {
      this._promptLevelUp();
    } else {
      this.cb.onHideUpgradeBar?.();
      this._syncHud();
    }
  }

  _promptLevelUp() {
    // 100% NON-BLOCKING: game never pauses or steals joystick control!
    this.upgrading = false;
    const pool = [...UPGRADES];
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

  gainXp(rawXp) {
    if (!this.player || rawXp <= 0) return;
    const ref = this.player;
    const amount = Math.max(1, Math.round(rawXp * ref.xpMult));
    ref.xp += amount;

    let leveledCount = 0;
    while (ref.xp >= ref.xpToNext && ref.level < 999) {
      ref.xp -= ref.xpToNext;
      ref.level += 1;
      ref.xpToNext = calcXpRequired(ref.level);
      leveledCount += 1;
    }

    for (const p of this.players) {
      if (p !== ref) {
        p.level = ref.level;
        p.xp = ref.xp;
        p.xpToNext = ref.xpToNext;
      }
      if (leveledCount > 0) {
        p.maxHp += 12 * leveledCount;
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.22));
        p.baseAtkBonus += 3 * leveledCount;
        p.invulnTimer = Math.max(p.invulnTimer, 0.55);
      }
    }

    if (leveledCount > 0) {
      this.pendingLevelUps += leveledCount;
      this.sound.playLevelUp();
      this.addFloatText(ref.x, ref.y - 36, `LEVEL UP! LV. ${ref.level}`, '#fde047', 18);
      this._spawnBurst(ref.x, ref.y, '#c084fc', 18);
      // Push nearby zombies back gently on Level Up so player never takes cheap hits!
      for (const e of this.enemies) {
        if (e.hp > 0 && dist(ref.x, ref.y, e.x, e.y) < 125) {
          const a = Math.atan2(e.y - ref.y, e.x - ref.x);
          e.vx += Math.cos(a) * 180;
          e.vy += Math.sin(a) * 180;
        }
      }
      if (!this.activeUpgradeChoices) {
        this._promptLevelUp();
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
    this._updateEffects(dt);
    this._tickUpgradeTimer(dt);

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
    for (const e of this.enemies) e.animTime += dt;
    for (const a of this.allies) a.animTime += dt;

    if (this.player) {
      const targetCamX = this.phase === 'BREACH' ? this.player.x * 0.35 : this.player.x;
      const targetCamY = this.phase === 'BREACH' ? this.player.y - 110 : this.player.y;
      this.camera.x += (targetCamX - this.camera.x) * Math.min(1, dt * 12);
      this.camera.y += (targetCamY - this.camera.y) * Math.min(1, dt * 12);
    }
    this._syncHud();
  }

  _tickUpgradeTimer(dt) {
    if (!this.activeUpgradeChoices) return;
    // Allow PC hotkeys 1, 2, 3 to pick instantly without mouse!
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

  _initStaticArenaLayout() {
    this.pillars = [
      { x: -250, y: -250, radius: 26 },
      { x: 250,  y: -250, radius: 26 },
      { x: -250, y: 250,  radius: 26 },
      { x: 250,  y: 250,  radius: 26 },
    ];
    this.prisms = [];
    this.hazards = [];
    if (this.biome === 'mirror') {
      this.prisms = [
        { x: -280, y: 0, radius: 22, cd: 0 },
        { x: 280,  y: 0, radius: 22, cd: 0 },
      ];
    } else if (this.biome === 'swamp') {
      this.hazards = [
        { kind: 'poison', x: -170, y: -150, radius: 75 },
        { kind: 'poison', x: 180,  y: 130,  radius: 80 },
        { kind: 'poison', x: -160, y: 190,  radius: 70 },
      ];
    } else if (this.biome === 'celestial') {
      this.hazards = [
        { kind: 'haste', x: -200, y: 0, radius: 55 },
        { kind: 'haste', x: 200,  y: 0, radius: 55 },
      ];
    }
  }

  applyWorldSnapshot(snap) {
    if (!this.isNetClient || !snap) return;
    const prevPhase = this.phase;
    this.phase = snap.phase;
    if (this.phase === 'ARENA' && (prevPhase !== 'ARENA' || this.pillars.length === 0)) {
      this._initStaticArenaLayout();
    }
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

        if (lp.id === this.selfPlayerId && sp.level > prevLv) {
          this.pendingLevelUps += (sp.level - prevLv);
          this.sound.playLevelUp();
          if (!this.activeUpgradeChoices) this._promptLevelUp();
        }
      }
      this.player = this.players.find((x) => x.id === this.selfPlayerId) || this.players[0];
    }

    this.enemies = (snap.enemies || []).map((se) => ({
      isBoss: se.b,
      isElite: se.el,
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
      animTime: this.time,
    }));

    const bossNow = this.enemies.find((e) => e.isBoss) || null;
    this.activeBoss = bossNow;
    this.cb.onBossUpdate(bossNow);

    this.allies = (snap.allies || []).map((sa) => ({
      sprite: sa.s, x: sa.x, y: sa.y, scale: sa.sc, flipX: sa.fx, isAlpha: sa.al, animTime: this.time,
    }));
    this.projectiles = (snap.proj || []).map((pr) => ({
      x: pr.x, y: pr.y, radius: pr.r, color: pr.c,
    }));
    this.enemyProjectiles = (snap.eproj || []).map((ep) => ({
      x: ep.x, y: ep.y, radius: ep.r, color: ep.c,
    }));
    this.pickups = snap.pickups || [];
    this.crates = snap.crates || [];
    this.barrels = snap.barrels || [];
    this.shadowSouls = snap.souls || [];
    this.shrine = snap.shrine || null;
    this.soulCore = snap.core ? { ...snap.core, radius: 30 } : null;
    this.telegraphs = (snap.tgs || []).map((t) => ({
      friendly: t.f, x: t.x, y: t.y, radius: t.r, timer: t.tm, maxTimer: t.mt, color: t.c,
    }));
    this.slashes = (snap.sl || []).map((s) => ({
      x: s.x, y: s.y, angle: s.a, arcHalf: s.ah, radius: s.r, color: s.c, life: 0.1, maxLife: 0.15,
    }));
    if (Array.isArray(snap.gates) && this.gateRows.length === snap.gates.length) {
      snap.gates.forEach((g, idx) => {
        this.gateRows[idx].triggered = g.t;
        this.gateRows[idx].left.val = g.lv;
        this.gateRows[idx].right.val = g.rv;
      });
    }
  }

  _buildWorldSnapshot() {
    return {
      phase: this.phase,
      waveIndex: this.waveIndex,
      kills: this.kills,
      shardsEarned: this.shardsEarned,
      eh: this.elitesHunted,
      et: this.elitesToHunt,
      core: this.soulCore ? { x: 0, y: 0, hp: Math.round(this.soulCore.hp), maxHp: this.soulCore.maxHp, timer: Number(this.soulCore.timer.toFixed(1)) } : null,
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
      })),
      enemies: this.enemies.map((e) => ({
        b: e.isBoss,
        el: e.isElite,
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
      })),
      allies: this.allies.map((a) => ({
        s: a.sprite, x: Math.round(a.x), y: Math.round(a.y), sc: a.scale, fx: a.flipX, al: a.isAlpha,
      })),
      proj: this.projectiles.slice(0, 35).map((pr) => ({
        x: Math.round(pr.x), y: Math.round(pr.y), r: pr.radius, c: pr.color,
      })),
      eproj: this.enemyProjectiles.slice(0, 35).map((ep) => ({
        x: Math.round(ep.x), y: Math.round(ep.y), r: ep.radius, c: ep.color,
      })),
      pickups: this.pickups.slice(0, 40).map((pk) => ({
        kind: pk.kind, x: Math.round(pk.x), y: Math.round(pk.y),
      })),
      crates: this.crates.map((c) => ({ x: c.x, y: c.y, hp: c.hp })),
      barrels: this.barrels.map((b) => ({ x: Math.round(b.x), y: Math.round(b.y) })),
      tgs: this.telegraphs.slice(0, 12).map((t) => ({
        f: !!t.friendly, x: Math.round(t.x), y: Math.round(t.y), r: t.radius, tm: Number(t.timer.toFixed(2)), mt: t.maxTimer, c: t.color,
      })),
      sl: this.slashes.slice(0, 10).map((s) => ({
        x: Math.round(s.x), y: Math.round(s.y), a: Number(s.angle.toFixed(2)), ah: Number(s.arcHalf.toFixed(2)), r: s.radius, c: s.color,
      })),
      souls: this.shadowSouls.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y), life: Number(s.life.toFixed(1)) })),
      gates: this.gateRows.map((r) => ({ t: r.triggered, lv: r.left.val, rv: r.right.val })),
    };
  }

  _update(dt) {
    this.time += dt;
    if (!this.player) return;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);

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
    }

    if (this.phase === 'BREACH') {
      this._updateBreachGates(dt);
      const living = this.players.filter((p) => !p.downed);
      const leadY = living.length ? Math.min(...living.map((p) => p.y)) : this.player.y;
      if (leadY <= -this.bridgeLength) {
        this._enterArenaPhase();
        return;
      }
    } else {
      this._updateArenaBiomeAndProps(dt);
    }

    this._updateAllies(dt);
    this._updateProjectiles(dt);
    this._updateEnemies(dt);
    this._updateTelegraphs(dt);
    this._updatePickups(dt);
    this._updateShadowSouls(dt);
    this._updateEffects(dt);

    // Arena Mission Progression
    if (this.phase === 'ARENA') {
      if (this.missionType === 'DEFEND' && this.soulCore && !this.bossSpawned) {
        if (this.soulCore.hurtFlash > 0) this.soulCore.hurtFlash -= dt;
        this.soulCore.timer -= dt;
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this.enemies.length < 22) {
          this.spawnTimer = 0.85;
          this._spawnPerimeterZombie(Math.random() < 0.12);
        }
        if (this.soulCore.timer <= 0) {
          // Crystal survived! Blast remaining fodder & summon Final Siege Boss!
          this.soulCore = null;
          this.waveRemainingToSpawn = 0;
          for (const e of [...this.enemies]) {
            if (!e.isBoss) this._damageEnemy(e, 99999, true, 0, 0, this.player);
          }
          this.addFloatText(0, -40, '💎 KRISTAL AMAN! KOMANDAN SERBUAN MUNCUL!', '#4ade80', 17);
          this._spawnStageBoss(this.stage.bossId, 0.9);
        }
      } else if (this.missionType === 'HUNT' && !this.bossSpawned) {
        if (this.waveRemainingToSpawn > 0) {
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0) {
            this.spawnTimer = 1.1;
            this._spawnPerimeterZombie(false);
            this.waveRemainingToSpawn--;
          }
        }
        if (this.elitesHunted >= this.elitesToHunt) {
          this.waveRemainingToSpawn = 0;
          this._spawnStageBoss(this.stage.bossId, 0.95);
        }
      } else {
        if (this.waveRemainingToSpawn > 0) {
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0) {
            const baseInterval = this.missionType === 'FRENZY' ? 0.24 : clamp(0.62 - this.stageIndex * 0.008, 0.26, 0.65);
            this.spawnTimer = baseInterval;
            const countNow = Math.min(this.waveRemainingToSpawn, this.missionType === 'FRENZY' ? 3 : 2);
            for (let k = 0; k < countNow; k++) {
              this._spawnPerimeterZombie(false);
              this.waveRemainingToSpawn--;
            }
          }
        } else if (this.enemies.length === 0) {
          if (this.mode === 'story' && this.bossSpawned) {
            for (const pk of this.pickups) {
              pk.x += (this.player.x - pk.x) * Math.min(1, dt * 14);
              pk.y += (this.player.y - pk.y) * Math.min(1, dt * 14);
            }
            this.victoryTimer += dt;
            if (this.victoryTimer >= 0.45) {
              for (const pk of this.pickups) {
                if (pk.kind === 'xp') this.shardsEarned += pk.shards || 0;
              }
              this.pickups = [];
              this._finishStage(true);
              return;
            }
          } else {
            this._startNextWave();
          }
        }
      }
    }

    if (this.isCoop && !this.isNetClient) {
      this.netSnapTimer -= dt;
      if (this.netSnapTimer <= 0) {
        this.netSnapTimer = 0.045;
        this.cb.onBroadcastSnapshot?.(this._buildWorldSnapshot());
      }
    }

    const camTarget = this.player;
    const targetCamX = this.phase === 'BREACH' ? camTarget.x * 0.35 : camTarget.x;
    const targetCamY = this.phase === 'BREACH' ? camTarget.y - 110 : camTarget.y;
    this.camera.x += (targetCamX - this.camera.x) * Math.min(1, dt * 10);
    this.camera.y += (targetCamY - this.camera.y) * Math.min(1, dt * 10);

    this._syncHud();
  }

  _updateArenaBiomeAndProps(dt) {
    // Periodic barrel respawn so players always have fun tactical explosions!
    if (this.barrels.length < 3) {
      this.barrelRespawnTimer -= dt;
      if (this.barrelRespawnTimer <= 0) {
        this.barrelRespawnTimer = this.missionType === 'FRENZY' ? 5.5 : 10.0;
        const ang = Math.random() * Math.PI * 2;
        const r = 170 + Math.random() * 190;
        this.barrels.push({
          x: clamp(Math.cos(ang) * r, -480, 480),
          y: clamp(Math.sin(ang) * r, -480, 480),
          hp: 18, radius: 16, flash: 0,
        });
      }
    }
    for (const b of this.barrels) {
      if (b.flash > 0) b.flash -= dt;
    }
    for (const pr of this.prisms) {
      if (pr.cd > 0) pr.cd -= dt;
    }

    // Blood Pact Shrine check
    if (this.shrine && !this.shrine.used) {
      let heroInside = null;
      for (const p of this.players) {
        if (!p.downed && dist(p.x, p.y, this.shrine.x, this.shrine.y) <= this.shrine.radius) {
          heroInside = p;
          break;
        }
      }
      if (heroInside) {
        this.shrine.charge += dt * 0.65;
        if (this.shrine.charge >= 1.0) {
          this.shrine.used = true;
          const cost = Math.floor(heroInside.hp * 0.15);
          heroInside.hp = Math.max(15, heroInside.hp - cost);
          this.shardsEarned += 12;
          const bonusUpg = UPGRADES[Math.floor(Math.random() * UPGRADES.length)];
          const lbl = this._applyUpgradeToHero(heroInside, bonusUpg);
          if (heroInside === this.player) this.appliedBuffLabels.push(lbl);
          this.sound.playUlti();
          this._spawnBurst(this.shrine.x, this.shrine.y, '#ef4444', 24);
          this.addFloatText(this.shrine.x, this.shrine.y - 30, `⛩️ KONTRAK DARAH: ${lbl} +◆12!`, '#fde047', 15);
        }
      } else {
        this.shrine.charge = Math.max(0, this.shrine.charge - dt * 0.3);
      }
    }

    // Hazards (Swamp poison slows zombies! Celestial haste speeds up heroes!)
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

    // Season 4 Biome: Meteor War Strikes (damages BOTH zombies and careless heroes!)
    if (this.biome === 'meteor') {
      this.meteorTimer -= dt;
      if (this.meteorTimer <= 0) {
        this.meteorTimer = 4.2;
        const mx = this.player.x + (Math.random() - 0.5) * 340;
        const my = this.player.y + (Math.random() - 0.5) * 340;
        this.telegraphs.push({
          friendly: false,
          damagesEnemiesToo: true,
          x: clamp(mx, -540, 540),
          y: clamp(my, -540, 540),
          radius: 85,
          timer: 1.05,
          maxTimer: 1.05,
          dmg: Math.round(24 * Math.sqrt(this.stage.diffScale || 1)),
          enemyDmg: Math.round(160 * (this.stage.diffScale || 1)),
          color: '#f97316',
        });
      }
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
        if (!p.downed && dist(p.x, p.y, s.x, s.y) <= 52) {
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

    const blastDmg = Math.round(145 * (this.stage.diffScale || 1));
    for (const e of this.enemies) {
      if (e.hp > 0 && dist(barrel.x, barrel.y, e.x, e.y) <= 130 + e.radius) {
        const a = Math.atan2(e.y - barrel.y, e.x - barrel.x);
        this._damageEnemy(e, blastDmg, true, Math.cos(a) * 280, Math.sin(a) * 280, this.player);
      }
    }
    // Chain-detonate nearby barrels!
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
      p.invulnTimer = Math.max(p.invulnTimer, 0.3);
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

      // Speed Lv.3 Evolution: Dash leaves behind a lightning blast!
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
      p.x += p.dashDirX * baseSpd * 2.9 * dt;
      p.y += p.dashDirY * baseSpd * 2.9 * dt;
    } else if (this.phase === 'BREACH') {
      const forwardSpd = 126 + mv.y * -55;
      p.x += mv.x * baseSpd * 1.12 * dt;
      p.y -= forwardSpd * dt;
      p.facingX = mv.x * 0.35;
      p.facingY = -1;
      if (Math.abs(mv.x) > 0.1) p.flipX = mv.x < 0;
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

    // Smooth pillar sliding collision in Arena
    if (this.phase === 'ARENA') {
      for (const pil of this.pillars) {
        const dx = p.x - pil.x;
        const dy = p.y - pil.y;
        const d = Math.hypot(dx, dy);
        const minD = p.radius + pil.radius;
        if (d > 0.01 && d < minD) {
          p.x = pil.x + (dx / d) * minD;
          p.y = pil.y + (dy / d) * minD;
        }
      }
      const lim = this.arenaHalf - p.radius - 6;
      p.x = clamp(p.x, -lim, lim);
      p.y = clamp(p.y, -lim, lim);
    } else {
      p.x = clamp(p.x, -this.bridgeHalfW + 18, this.bridgeHalfW - 18);
    }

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

  _updateBreachGates(dt) {
    for (const row of this.gateRows) {
      if (row.left.flash > 0) row.left.flash -= dt;
      if (row.right.flash > 0) row.right.flash -= dt;
      if (row.triggered) continue;

      for (const p of this.players) {
        if (!p.downed && p.y <= row.y + 14) {
          row.triggered = true;
          const chosen = p.x < 0 ? row.left : row.right;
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
    this.appliedBuffLabels.push(txt);
    this.addFloatText(this.player.x, this.player.y - 32, txt, pos ? '#4ade80' : '#f87171', 16);
    this._spawnBurst(this.player.x, this.player.y, pos ? '#4ade80' : '#ef4444', 14);
  }

  _hitGateWithAttack(hx, hy, radius) {
    if (this.phase !== 'BREACH') return false;
    let hitAny = false;
    for (const row of this.gateRows) {
      if (row.triggered) continue;
      if (Math.abs(hy - row.y) > radius + 22) continue;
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
    if (this.phase === 'BREACH') {
      let best = null;
      let bestD = 180;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = dist(p.x, p.y, e.x, e.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (best) {
        const dx = best.x - p.x;
        const dy = best.y - p.y;
        const l = Math.hypot(dx, dy) || 1;
        return { x: dx / l, y: dy / l };
      }
      return { x: 0, y: -1 };
    }

    let nearest = null;
    let nearestD = maxDist;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d < nearestD) { nearestD = d; nearest = e; }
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
    return { x: p.facingX, y: p.facingY };
  }

  _performPrimaryAttack(p) {
    const odAspd = (p.overdriveTimer > 0 ? 1.6 : 1.0) * (p.hasteTimer > 0 ? 1.25 : 1.0);
    const interval = p.cfg.attackInterval / Math.max(0.4, p.atkSpeedMult * odAspd);
    p.attackTimer = interval;

    // 3-Hit Combo Progression (Hit 1 -> Hit 2 -> Hit 3 FINISHER!)
    const step = p.comboStep;
    const isFinisher = step === 2;
    p.comboStep = (step + 1) % 3;
    p.comboWindow = 1.15;
    const comboMult = isFinisher ? 1.55 : step === 1 ? 1.15 : 1.0;

    // ASPD Lv.3 Evolution: Automatic Phantom Shadow Bolt!
    const hasPhantomEvo = (p.upgradeStacks.aspd_up || 0) >= 3;

    if (p.cfg.attackType === 'ranged_bow') {
      const dir = this._findAimDirection(p, 390);
      const roll = this._calcHeroDamage(p, comboMult);
      this.sound.playArrow();
      this.projectiles.push({
        owner: p,
        x: p.x + dir.x * 16,
        y: p.y + dir.y * 16,
        vx: dir.x * (isFinisher ? 590 : 520),
        vy: dir.y * (isFinisher ? 590 : 520),
        radius: isFinisher ? 12 : 8,
        dmg: roll.dmg,
        crit: roll.crit || isFinisher,
        pierce: isFinisher ? 4 : 2,
        hitIds: new Set(),
        color: isFinisher ? '#38bdf8' : '#fde047',
        life: 0.95,
      });
      if (p.level >= 3 || isFinisher || p.overdriveTimer > 0) {
        const baseAng = Math.atan2(dir.y, dir.x);
        [-0.14, 0.14].forEach((off) => {
          this.projectiles.push({
            owner: p,
            x: p.x, y: p.y,
            vx: Math.cos(baseAng + off) * 510,
            vy: Math.sin(baseAng + off) * 510,
            radius: 6,
            dmg: Math.max(1, Math.round(roll.dmg * 0.55)),
            crit: false,
            pierce: 1,
            hitIds: new Set(),
            color: '#fef08a',
            life: 0.8,
          });
        });
      }
      if (hasPhantomEvo) this._firePhantomBolt(p, dir);
      return;
    }

    // Melee 3-Hit Combo
    const range = Math.round(p.cfg.attackRange * (isFinisher ? 1.32 : 1.0) * (p.overdriveTimer > 0 ? 1.18 : 1.0));
    const dir = this._findAimDirection(p, range * 1.65);
    const angle = Math.atan2(dir.y, dir.x);
    const baseArc = p.cfg.attackType === 'melee_wide' ? 1.25 : p.cfg.attackType === 'melee_spear' ? 0.65 : 0.95;
    const arcHalf = isFinisher ? Math.min(Math.PI, baseArc * 1.45) : baseArc;
    const knock = (p.cfg.attackType === 'melee_spear' ? 210 : 125) * (isFinisher ? 1.5 : 1.0);

    this.sound.playSlash();
    this.slashes.push({
      x: p.x + dir.x * (isFinisher ? 24 : 18),
      y: p.y + dir.y * (isFinisher ? 24 : 18),
      angle,
      arcHalf,
      radius: range,
      color: isFinisher ? '#fde047' : p.cfg.color,
      life: isFinisher ? 0.2 : 0.14,
      maxLife: isFinisher ? 0.2 : 0.14,
    });

    // Launch wave projectile during BREACH, Finisher, or ECLIPSE OVERDRIVE!
    if (this.phase === 'BREACH' || p.overdriveTimer > 0 || isFinisher) {
      const waveRoll = this._calcHeroDamage(p, p.overdriveTimer > 0 ? 0.95 : 0.75);
      this.projectiles.push({
        owner: p,
        x: p.x + dir.x * 16,
        y: p.y + dir.y * 16,
        vx: dir.x * 450,
        vy: dir.y * 450,
        radius: isFinisher ? 14 : 11,
        dmg: waveRoll.dmg,
        crit: waveRoll.crit,
        pierce: p.overdriveTimer > 0 ? 3 : 2,
        hitIds: new Set(),
        color: p.overdriveTimer > 0 ? '#fde047' : p.cfg.color,
        life: 0.58,
      });
    }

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
        }
      }
    }
    if (landedFinisher && !this.isCoop) {
      this.hitStopTimer = 0.025; // Crisp 25ms tactile micro hit-stop on 3rd-hit Finisher!
    }

    // Check interactive props (Crates, Barrels, Mirror Prisms)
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
  }

  _firePhantomBolt(p, dir) {
    const roll = this._calcHeroDamage(p, 0.65);
    this.projectiles.push({
      owner: p,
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
        x: prism.x, y: prism.y,
        vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
        radius: 9, dmg: Math.round(dmg * 1.15), crit: true,
        pierce: 3, hitIds: new Set(), color: '#38bdf8', life: 0.9,
      });
    }
  }

  _castHeroSkill(p) {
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
      [-0.22, 0, 0.22].forEach((off) => {
        const a = baseA + off;
        this.projectiles.push({
          owner: p,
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
        if (!allyHero.downed && dist(p.x, p.y, allyHero.x, allyHero.y) <= 180) {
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
    }
  }

  _castHeroUlti(p) {
    p.ultiCdTimer = p.cfg.ultiCd * (1 - p.cdr);
    this.sound.playUlti();
    this.shake = 9;
    const id = p.cfg.id;

    if (id === 'raka') {
      const specs = [
        { kind: 'fenrir', sprite: 'fenrir', scale: 3.1, spd: 260 },
        { kind: 'jailer', sprite: 'ally_jailer', scale: 2.7, spd: 215 },
        { kind: 'jailer', sprite: 'ally_jailer', scale: 2.7, spd: 215 },
      ];
      specs.forEach((s, idx) => {
        if (this.allies.length >= 8) this.allies.shift();
        const a = (idx / 3) * Math.PI * 2;
        this.allies.push({
          owner: p,
          kind: s.kind,
          sprite: s.sprite,
          x: p.x + Math.cos(a) * 45,
          y: p.y + Math.sin(a) * 45,
          radius: 14,
          scale: s.scale,
          speed: s.spd,
          dmgFactor: 0.8,
          atkTimer: 0,
          permanent: false,
          life: 18,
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

  _updateAllies(dt) {
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i];
      const owner = a.owner || this.player;
      a.animTime += dt;
      if (!a.permanent) {
        a.life -= dt;
        if (a.life <= 0) {
          this._spawnBurst(a.x, a.y, '#a855f7', 8);
          this.allies.splice(i, 1);
          continue;
        }
      }
      if (a.atkTimer > 0) a.atkTimer -= dt;

      let target = null;
      let bestD = 440;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = dist(a.x, a.y, e.x, e.y);
        if (d < bestD) { bestD = d; target = e; }
      }

      if (target) {
        const dx = target.x - a.x;
        const dy = target.y - a.y;
        const l = Math.hypot(dx, dy) || 1;
        a.flipX = dx < 0;
        if (l > target.radius + 14) {
          a.x += (dx / l) * a.speed * dt;
          a.y += (dy / l) * a.speed * dt;
        }
        if (l <= target.radius + 28 && a.atkTimer <= 0) {
          a.atkTimer = a.isAlpha ? 0.36 : 0.48;
          const factor = a.dmgFactor || 0.75;
          const dmg = Math.max(5, Math.round((owner.baseAtk + owner.baseAtkBonus) * owner.atkMult * factor * owner.summonDmgMult));
          this._damageEnemy(target, dmg, a.isAlpha, (dx / l) * 95, (dy / l) * 95, owner, true);
          this._spawnBurst(target.x, target.y, a.isAlpha ? '#fde047' : '#c084fc', 5);
        }
      } else {
        const slotAng = this.time * 1.8 + i * 2.1;
        const tx = owner.x + Math.cos(slotAng) * 54;
        const ty = owner.y + Math.sin(slotAng) * 54;
        const dx = tx - a.x;
        const dy = ty - a.y;
        a.x += dx * Math.min(1, dt * 5);
        a.y += dy * Math.min(1, dt * 5);
        if (Math.abs(dx) > 1) a.flipX = dx < 0;
      }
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

      // Mirror Prism refraction!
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
      if (removed) this.projectiles.splice(i, 1);
    }

    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      ep.life -= dt;
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;
      if (ep.life <= 0) {
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      // Stone Pillars block enemy projectiles!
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
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemies.splice(i, 1);
        continue;
      }
      e.animTime += dt;
      if (e.hurtFlash > 0) e.hurtFlash -= dt;
      if (e.slowTimer > 0) e.slowTimer -= dt;
      if (e._orbHitCd > 0) e._orbHitCd -= dt;

      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vx *= Math.pow(0.04, dt);
      e.vy *= Math.pow(0.04, dt);

      // In DEFEND missions, half of non-boss zombies target the Soul Crystal if closer!
      const nearestHero = this._nearestLivingHero(e.x, e.y);
      let targetObj = nearestHero;
      let targetingCore = false;
      if (this.soulCore && !e.isBoss && dist(e.x, e.y, 0, 0) < dist(e.x, e.y, nearestHero.x, nearestHero.y) + 60) {
        targetObj = this.soulCore;
        targetingCore = true;
      }

      const dx = targetObj.x - e.x;
      const dy = targetObj.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.flipX = dx < 0;
      const spdMult = (e.slowTimer > 0 ? 0.5 : 1.0) * (e.enraged ? 1.25 : 1.0);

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

      if (this.phase === 'ARENA') {
        for (const pil of this.pillars) {
          const px = e.x - pil.x;
          const py = e.y - pil.y;
          const pd = Math.hypot(px, py);
          const minP = e.radius + pil.radius;
          if (pd > 0.01 && pd < minP) {
            e.x = pil.x + (px / pd) * minP;
            e.y = pil.y + (py / pd) * minP;
          }
        }
        const lim = this.arenaHalf - e.radius;
        e.x = clamp(e.x, -lim, lim);
        e.y = clamp(e.y, -lim, lim);
      } else {
        e.x = clamp(e.x, -this.bridgeHalfW + e.radius, this.bridgeHalfW - e.radius);
      }

      if (!e.explodes) {
        if (targetingCore && this.soulCore && dist(e.x, e.y, 0, 0) <= e.radius + this.soulCore.radius) {
          if ((e._coreHitCd || 0) <= 0) {
            e._coreHitCd = 0.8;
            this.soulCore.hp = Math.max(0, this.soulCore.hp - e.atk);
            this.soulCore.hurtFlash = 0.14;
            this.addFloatText(0, -34, `💎 -${e.atk}`, '#f87171', 14);
            if (this.soulCore.hp <= 0) {
              this._finishStage(false);
              return;
            }
          }
        }
        if (e._coreHitCd > 0) e._coreHitCd -= dt;

        for (const p of this.players) {
          if (!p.downed && dist(e.x, e.y, p.x, p.y) <= e.radius + p.radius - 3) {
            this._damagePlayer(p, e.atk, e);
          }
        }
      }
    }
  }

  _updateBossAI(b, targetHero, dx, dy, d, spdMult, dt) {
    // 2-PHASE BOSS ENRAGE AT 50% HP!
    if (!b.enraged && b.hp <= b.maxHp * 0.5) {
      b.enraged = true;
      this.shake = 12;
      this.sound.playBossWarn();
      this._spawnBurst(b.x, b.y, '#ef4444', 30);
      this.slashes.push({ x: b.x, y: b.y, angle: 0, arcHalf: Math.PI, radius: 165, color: '#ef4444', life: 0.35, maxLife: 0.35 });
      this.addFloatText(b.x, b.y - 50, `🔥 ${b.name} MENGAMUK (FASE 2)!`, '#fde047', 18);
    }

    if (b.chargeTimer > 0) {
      b.chargeTimer -= dt;
      b.x += b.chargeVx * dt;
      b.y += b.chargeVy * dt;
      return;
    }

    b.x += (dx / d) * b.speed * spdMult * dt;
    b.y += (dy / d) * b.speed * spdMult * dt;

    b.actionTimer -= dt * (b.enraged ? 1.32 : 1.0);
    if (b.actionTimer > 0) return;

    const baseA = Math.atan2(dy, dx);
    if (b.pattern === 'hound') {
      b.actionTimer = 2.8;
      b.chargeTimer = 0.36;
      b.chargeVx = Math.cos(baseA) * (b.enraged ? 370 : 320);
      b.chargeVy = Math.sin(baseA) * (b.enraged ? 370 : 320);
      const angles = b.enraged ? [-0.42, -0.2, 0, 0.2, 0.42] : [-0.28, 0, 0.28];
      angles.forEach((off) => {
        this.enemyProjectiles.push({
          x: b.x, y: b.y,
          vx: Math.cos(baseA + off) * 235, vy: Math.sin(baseA + off) * 235,
          radius: 9, dmg: b.atk, color: '#ef4444', life: 2.2,
        });
      });
    } else if (b.pattern === 'jailer') {
      b.actionTimer = 3.2;
      for (const p of this.players) {
        if (p.downed) continue;
        this.telegraphs.push({
          friendly: false,
          x: p.x + (Math.random() - 0.5) * 40,
          y: p.y + (Math.random() - 0.5) * 40,
          radius: b.enraged ? 78 : 65, timer: 0.85, maxTimer: 0.85, dmg: b.atk, color: '#c084fc',
        });
      }
      if (this.enemies.length < 18) {
        this._spawnZombie('runner', b.x + 45, b.y, 1.0, false);
      }
    } else if (b.pattern === 'korgath') {
      b.actionTimer = 3.0;
      const bolts = b.enraged ? 12 : 8;
      for (let k = 0; k < bolts; k++) {
        const a = (k / bolts) * Math.PI * 2;
        this.enemyProjectiles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 215, vy: Math.sin(a) * 215,
          radius: 10, dmg: b.atk, color: '#f97316', life: 2.1,
        });
      }
      this.telegraphs.push({
        friendly: false,
        x: targetHero.x, y: targetHero.y,
        radius: 85, timer: 0.9, maxTimer: 0.9, dmg: Math.round(b.atk * 1.2), color: '#ef4444',
      });
    } else if (b.pattern === 'kael') {
      b.actionTimer = 2.3;
      b.chargeTimer = 0.32;
      b.chargeVx = Math.cos(baseA) * 375;
      b.chargeVy = Math.sin(baseA) * 375;
      for (let k = -2; k <= 2; k++) {
        const a = baseA + k * 0.22;
        this.enemyProjectiles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 255, vy: Math.sin(a) * 255,
          radius: 9, dmg: b.atk, color: '#ef4444', life: 2.0,
        });
      }
    } else {
      b.actionTimer = 2.6;
      const count = b.enraged ? 14 : 10;
      for (let k = 0; k < count; k++) {
        const a = this.time + (k / count) * Math.PI * 2;
        this.enemyProjectiles.push({
          x: b.x, y: b.y,
          vx: Math.cos(a) * 225, vy: Math.sin(a) * 225,
          radius: 9, dmg: b.atk, color: '#facc15', life: 2.5,
        });
      }
      for (let k = 0; k < 3; k++) {
        this.telegraphs.push({
          friendly: false,
          x: targetHero.x + (Math.random() - 0.5) * 170,
          y: targetHero.y + (Math.random() - 0.5) * 170,
          radius: 70, timer: 0.85, maxTimer: 0.85, dmg: b.atk, color: '#fde047',
        });
      }
    }
  }

  _updateTelegraphs(dt) {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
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

    // ATK Lv.3 Evolution: Chain Lightning Arcs to 2 nearby zombies!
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
        this.addFloatText(e.x, e.y - 44, `👑 JENDERAL ELITE TUMBANG (${this.elitesHunted}/${this.elitesToHunt})!`, '#fde047', 16);
      }

      if (killer && !killer.downed) {
        // Combo Streak & Eclipse Overdrive Fever charge!
        killer.comboCount += 1;
        killer.comboDecay = 3.6;
        if (killer.overdriveTimer <= 0) {
          killer.fever = Math.min(100, killer.fever + (e.isElite || e.isBoss ? 24 : 7.5));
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
          // Vamp Lv.3 Evolution: Crimson Blood Nova every 8 kills!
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
      if (Math.random() < 0.09 || e.isBoss) {
        this.pickups.push({ kind: 'heal', x: e.x + 14, y: e.y, val: e.isBoss ? 60 : 24 });
      }

      // ELITE ZOMBIE SIGNATURE REWARDS: Shadow Extraction Soul Circle + Golden Jackpot Chest!
      if (e.isElite && this.phase === 'ARENA') {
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
          life: 9.0,
        });
        this.pickups.push({ kind: 'chest', x: e.x - 16, y: e.y + 8, shards: 6 });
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
    if (p === this.player) this.shake = 7;
    this.sound.playPlayerHurt();
    this.addFloatText(p.x, p.y - 26, `-${finalDmg}`, '#ef4444', 15);

    // Armor Lv.3 Evolution: Thorns reflection damage!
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
          this.shardsEarned += pk.shards || 0;
          this.gainXp(pk.val);
        } else if (pk.kind === 'heal') {
          this.sound.playGate(true);
          collector.hp = Math.min(collector.maxHp, collector.hp + pk.val);
          this.addFloatText(collector.x, collector.y - 24, `+${pk.val} HP`, '#4ade80', 14);
        } else if (pk.kind === 'chest') {
          this.sound.playLevelUp();
          this.shardsEarned += pk.shards || 6;
          collector.hp = Math.min(collector.maxHp, collector.hp + 30);
          collector.atkMult += 0.1;
          this._spawnBurst(collector.x, collector.y, '#fde047', 16);
          this.addFloatText(collector.x, collector.y - 32, '🎁 JACKPOT PETI: +10% ATK, +30 HP & ◆6!', '#fde047', 14);
        }
        this.pickups.splice(i, 1);
      }
    }
  }

  _spawnPerimeterZombie(isElite = false) {
    const anchor = this.soulCore || this._nearestLivingHero(0, 0);
    const mix = this.currentWaveMix || ['walker'];
    const typeId = mix[Math.floor(Math.random() * mix.length)];
    const ang = Math.random() * Math.PI * 2;
    const r = 340 + Math.random() * 140;
    const lim = this.arenaHalf - 40;
    const zx = clamp(anchor.x + Math.cos(ang) * r, -lim, lim);
    const zy = clamp(anchor.y + Math.sin(ang) * r, -lim, lim);
    const waveScale = this.mode === 'free' ? 1 + (this.waveIndex - 1) * 0.16 : 1;
    this._spawnZombie(typeId, zx, zy, waveScale, isElite || Math.random() < 0.06);
  }

  addFloatText(x, y, text, color = '#fff', size = 13) {
    if (this.floatTexts.length > 45) this.floatTexts.shift();
    this.floatTexts.push({ x, y, text, color, size, life: 0.8, maxLife: 0.8 });
  }

  _spawnBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 150) this.particles.shift();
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
  }

  _finishStage(victory) {
    this.running = false;
    this.activeUpgradeChoices = null;
    this.cb.onHideUpgradeBar?.();
    this.input.reset();
    this.cb.onBossUpdate(null);
    const bonusShards = victory ? this.stage.rewardShards : Math.floor(this.shardsEarned * 0.25);
    const res = {
      victory,
      mode: this.mode,
      stageIndex: this.stageIndex,
      stage: this.stage,
      level: this.player.level,
      kills: this.kills,
      wave: this.waveIndex,
      shards: this.shardsEarned + bonusShards,
    };
    if (this.isCoop && !this.isNetClient) {
      this.cb.onBroadcastMatchEnd?.(res);
    }
    this.cb.onStageEnd(res);
  }

  _syncHud() {
    if (!this.player) return;
    let phaseTitle = '';
    let objective = '';
    const coopTag = this.isCoop ? ` [CO-OP ${this.players.length}P]` : '';
    if (this.phase === 'BREACH') {
      const pct = clamp(Math.round((Math.abs(this.player.y) / this.bridgeLength) * 100), 0, 100);
      phaseTitle = `${this.stage.num} • BREACH (${pct}%)${coopTag}`;
      objective = 'Tembak gerbang merah jadi hijau & lewati gerbang penguat!';
    } else if (this.mode === 'story') {
      phaseTitle = `${this.stage.num} • ${this.stage.missionBadge}${coopTag}`;
      if (this.activeBoss) {
        objective = `Kalahkan ${this.activeBoss.name}${this.activeBoss.enraged ? ' (FASE 2!)' : ''}!`;
      } else if (this.missionType === 'DEFEND' && this.soulCore) {
        objective = `💎 Jaga Kristal Jiwa: ${Math.ceil(this.soulCore.timer)}d tersisa (HP ${this.soulCore.hp}/${this.soulCore.maxHp})`;
      } else if (this.missionType === 'HUNT' && !this.bossSpawned) {
        objective = `👑 Buru Jenderal Elite: ${this.elitesHunted}/${this.elitesToHunt} • Injak jiwa ungu utk Ekstrak!`;
      } else {
        objective = `Basmi Zombie & Ledakkan Tong! (Gelombang ${this.waveIndex}/${this.stage.waves.length}) • Kill: ${this.kills}`;
      }
    } else {
      phaseTitle = `FREE PLAY • WAVE ${this.waveIndex}${coopTag}`;
      objective = `Injak jiwa Elite (◐) utk Ekstrak Bayangan! • Kill: ${this.kills}`;
    }

    this.cb.onHudUpdate({
      player: this.player,
      shards: this.shardsEarned,
      phaseTitle,
      objective,
      buffs: this.appliedBuffLabels.slice(-4),
    });
  }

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

    if (this.phase === 'BREACH') {
      this._drawBreachWorld(ctx);
    } else {
      this._drawArenaWorld(ctx);
    }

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

    // Blood Pact Shrine
    if (this.shrine && !this.shrine.used && this.phase === 'ARENA') {
      const sh = this.shrine;
      ctx.save();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.2)';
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

    // Shadow Soul Extraction Circles ("◐ EKSTRAK BAYANGAN!")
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

    // Pickups (XP, Heal, Golden Jackpot Chest)
    for (const pk of this.pickups) {
      if (pk.kind === 'xp') {
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(pk.x - 4, pk.y - 4, 8, 8);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(pk.x - 2, pk.y - 2, 3, 3);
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

    // Stone Pillars, Mirror Prisms, Soul Crates & Explosive Barrels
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

    // Allies (Fenrir, Alpha Fenrir, & Extracted Shadow Zombies!)
    for (const a of this.allies) {
      if (a.isAlpha) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 24, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.sprites.draw(ctx, a.sprite, a.x, a.y, a.scale, a.flipX, a.animTime, false);
    }

    // Subtle Auto-Aim Target Reticle under locked nearest zombie in Arena
    if (this.phase === 'ARENA' && this.player && !this.player.downed && this.enemies.length > 0) {
      const aimMax = this.player.cfg.attackType === 'ranged_bow' ? 390 : this.player.cfg.attackRange * 1.65;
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

    // Enemies, Crowned Elites, & 2-Phase Bosses
    for (const e of this.enemies) {
      if (e.isElite || e.enraged) {
        ctx.strokeStyle = e.enraged ? '#ef4444' : '#fde047';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.sprites.draw(ctx, e.sprite, e.x, e.y, e.scale, e.flipX, e.animTime, e.hurtFlash > 0);
      if (e.isElite) {
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('👑', e.x, e.y - e.radius - 14);
      }
      if (!e.isBoss && (e.hp < e.maxHp || e.isElite)) {
        const bw = e.isElite ? 36 : 28;
        ctx.fillStyle = '#090712';
        ctx.fillRect(e.x - bw / 2, e.y - e.radius - 12, bw, 5);
        ctx.fillStyle = e.isElite ? '#fde047' : '#ef4444';
        ctx.fillRect(e.x - bw / 2 + 1, e.y - e.radius - 11, (bw - 2) * clamp(e.hp / e.maxHp, 0, 1), 3);
      }
    }

    // Hero Players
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
        this.sprites.draw(ctx, p.cfg.sprite, p.x, p.y, 3.0, p.flipX, 0, false);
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
        this.sprites.draw(ctx, p.cfg.sprite, p.x, p.y, 3.1, p.flipX, p.animTime, p.hurtFlash > 0);
      }

      if (this.isCoop) {
        ctx.font = '900 10px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = p === this.player ? '#fde047' : '#38bdf8';
        ctx.fillText(p.name, p.x, p.y - 36);
        const bw = 32;
        ctx.fillStyle = '#090712';
        ctx.fillRect(p.x - bw / 2, p.y - 32, bw, 4);
        ctx.fillStyle = p === this.player ? '#22c55e' : '#38bdf8';
        ctx.fillRect(p.x - bw / 2 + 1, p.y - 31, (bw - 2) * clamp(p.hp / p.maxHp, 0, 1), 2);
      }

      if (p.orbitBlades > 0) {
        const evolvedOrb = (p.upgradeStacks?.orb_blade || 0) >= 3;
        const orbR = evolvedOrb ? 78 : 64;
        for (let i = 0; i < p.orbitBlades; i++) {
          const a = p.orbitAngle + (i / p.orbitBlades) * Math.PI * 2;
          const ox = p.x + Math.cos(a) * orbR;
          const oy = p.y + Math.sin(a) * orbR;
          ctx.fillStyle = evolvedOrb ? '#ef4444' : '#c084fc';
          const sz = evolvedOrb ? 16 : 12;
          ctx.fillRect(ox - sz / 2, oy - sz / 2, sz, sz);
          ctx.fillStyle = '#fde047';
          ctx.fillRect(ox - 4, oy - 4, 8, 8);
        }
      }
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
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 0.82, s.angle - s.arcHalf, s.angle + s.arcHalf);
      ctx.stroke();
      ctx.restore();
    }

    for (const pr of this.projectiles) {
      ctx.fillStyle = pr.color;
      ctx.fillRect(pr.x - pr.radius * 0.6, pr.y - pr.radius * 0.6, pr.radius * 1.2, pr.radius * 1.2);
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

    ctx.restore();
  }

  _drawBreachWorld(ctx) {
    const th = this.stage.theme;
    const tile = 48;
    const yStart = -this.bridgeLength - 140;
    const yEnd = 180;

    for (let y = yStart; y < yEnd; y += tile) {
      for (let x = -this.bridgeHalfW; x < this.bridgeHalfW; x += tile) {
        const checker = ((Math.floor(x / tile) + Math.floor(y / tile)) & 1) === 0;
        ctx.fillStyle = checker ? th.floorA : th.floorB;
        ctx.fillRect(x, y, tile, tile);
      }
    }

    ctx.fillStyle = th.wall;
    ctx.fillRect(-this.bridgeHalfW - 10, yStart, 10, yEnd - yStart);
    ctx.fillRect(this.bridgeHalfW, yStart, 10, yEnd - yStart);

    ctx.textAlign = 'center';
    for (const row of this.gateRows) {
      if (row.triggered) continue;
      for (const g of [row.left, row.right]) {
        const pos = g.val >= 0;
        const w = g.x2 - g.x1;
        const cx = (g.x1 + g.x2) / 2;
        ctx.fillStyle = g.flash > 0
          ? 'rgba(255, 255, 255, 0.7)'
          : pos ? 'rgba(34, 197, 94, 0.32)' : 'rgba(239, 68, 68, 0.36)';
        ctx.fillRect(g.x1, row.y - 24, w, 48);
        ctx.strokeStyle = pos ? '#4ade80' : '#f87171';
        ctx.lineWidth = 3;
        ctx.strokeRect(g.x1, row.y - 24, w, 48);

        ctx.font = '900 11px "Courier New", monospace';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(g.label, cx, row.y - 6);
        ctx.font = '900 17px "Courier New", monospace';
        ctx.fillStyle = pos ? '#86efac' : '#fca5a5';
        const suffix = ['atk', 'aspd', 'crit', 'xp'].includes(g.kind) ? '%' : '';
        ctx.fillText(`${g.val >= 0 ? '+' : ''}${g.val}${suffix}`, cx, row.y + 15);
      }
    }

    const py = -this.bridgeLength;
    ctx.fillStyle = 'rgba(168, 85, 247, 0.38)';
    ctx.beginPath();
    ctx.arc(0, py, 75, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.font = '900 14px "Courier New", monospace';
    ctx.fillStyle = '#fde047';
    ctx.fillText('GERBANG ARENA DUNGEON', 0, py - 88);
  }

  _drawArenaWorld(ctx) {
    const th = this.stage.theme;
    const half = this.arenaHalf;
    const tile = 64;

    const viewW = (this.width / this.camera.zoom) * 0.6 + 90;
    const viewH = (this.height / this.camera.zoom) * 0.6 + 90;
    const x0 = Math.max(-half, Math.floor((this.camera.x - viewW) / tile) * tile);
    const x1 = Math.min(half, Math.ceil((this.camera.x + viewW) / tile) * tile);
    const y0 = Math.max(-half, Math.floor((this.camera.y - viewH) / tile) * tile);
    const y1 = Math.min(half, Math.ceil((this.camera.y + viewH) / tile) * tile);

    for (let y = y0; y < y1; y += tile) {
      for (let x = x0; x < x1; x += tile) {
        const checker = ((Math.floor(x / tile) + Math.floor(y / tile)) & 1) === 0;
        ctx.fillStyle = checker ? th.floorA : th.floorB;
        ctx.fillRect(x, y, tile, tile);
      }
    }

    ctx.strokeStyle = 'rgba(192, 132, 252, 0.16)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = th.wall;
    ctx.lineWidth = 14;
    ctx.strokeRect(-half, -half, half * 2, half * 2);
    ctx.strokeStyle = th.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(-half, -half, half * 2, half * 2);
  }
}
