// Crisp Procedural 16-Bit Pixel Art Sprite Generator & Renderer
// Every hero, summon, zombie, and boss matches the story's character designs in pixel art form.

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function drawGrid(ctx, rows, palette, ox = 0, oy = 0) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || !palette[ch]) continue;
      ctx.fillStyle = palette[ch];
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

export class SpriteBank {
  constructor() {
    this.cache = new Map();
    this._buildAll();
  }

  _buildAll() {
    // 4 Playable Heroes (2 frames walk/idle + distinct silhouettes & colors)
    this._makeHumanoid('raka', {
      O: '#090712', // dark outline
      H: '#181622', // messy black hair
      h: '#2c283e', // hair highlight
      S: '#e2b99b', // skin
      E: '#c084fc', // glowing purple-gold eyes
      C: '#333645', // tattered dark-gray hoodie
      c: '#1e202b', // inner black tactical shirt
      A: '#a855f7', // purple eclipse wrist seal
      P: '#171821', // black cargo pants
      B: '#0f1016', // combat boots
      W: '#c084fc', // dragon-fang purple dagger
    });

    this._makeHumanoid('mina', {
      O: '#090712',
      H: '#7c2d12', // auburn ponytail
      h: '#b45309',
      S: '#f1c6a7',
      E: '#f59e0b', // amber eyes
      C: '#3f6212', // olive-green archer vest
      c: '#e7e5e4', // cream inner tunic
      A: '#78350f', // leather bracer
      P: '#292524', // dark fitted leggings
      B: '#573016', // brown boots
      W: '#fde047', // recurve bow highlight
    }, true);

    this._makeHumanoid('kael', {
      O: '#090712',
      H: '#e2d3a8', // slicked pale blond hair
      h: '#fef3c7',
      S: '#ecc5a8',
      E: '#38bdf8',
      C: '#cbd5e1', // gleaming silver plate armor
      c: '#1e3a8a', // royal blue cape
      A: '#f97316', // orange flame trim
      P: '#475569', // steel greaves
      B: '#94a3b8',
      W: '#fb923c', // flame longsword
    });

    this._makeHumanoid('garan', {
      O: '#090712',
      H: '#94a3b8', // graying white hair & beard
      h: '#e2e8f0',
      S: '#d6a98a',
      E: '#facc15',
      C: '#3f3f46', // ancient dark armor
      c: '#eab308', // golden lion emblem
      A: '#71717a', // broken iron shackles
      P: '#27272a',
      B: '#451a03',
      W: '#cbd5e1', // heavy iron spear
    });

    // 4 Additional Unlockable Season 2-5 Playable Heroes (Bespoke silhouettes for Nyxara & Damian!)
    this._makeNyxaraSprite('nyxara');
    this._makeDamianSprite('damian');

    this._makeHumanoid('ignis', {
      O: '#05140b',
      H: '#e2e8f0',
      h: '#4ade80',
      S: '#bbf7d0',
      E: '#22c55e',
      C: '#14532d',
      c: '#4ade80',
      A: '#86efac',
      P: '#052e16',
      B: '#166534',
      W: '#4ade80',
    });

    this._makeHumanoid('vael', {
      O: '#1e1b18',
      H: '#f1f5f9',
      h: '#ffffff',
      S: '#ffffff',
      E: '#facc15',
      C: '#f8fafc',
      c: '#eab308',
      A: '#fde047',
      P: '#334155',
      B: '#ca8a04',
      W: '#fde047',
    });

    // Summons
    this._makeWolf('fenrir', {
      O: '#070510',
      B: '#18122b',
      b: '#2e1a47',
      F: '#a855f7',
      E: '#e9d5ff',
    });

    this._makeHumanoid('ally_jailer', {
      O: '#090712',
      H: '#1e1b4b',
      h: '#4c1d95',
      S: '#52525b', // iron mask
      E: '#c084fc', // neon purple eye slits
      C: '#2e1065',
      c: '#171717',
      A: '#a855f7',
      P: '#18181b',
      B: '#09090b',
      W: '#c084fc',
    });

    // Extracted Undead Shadow Soldiers (purple-black spectral versions of defeated Elite Zombies!)
    this._makeZombie('shadow_walker', {
      O: '#070312', S: '#4c1d95', s: '#2e1065', E: '#e9d5ff', C: '#1e1b4b', P: '#0f0a1e',
    });
    this._makeZombie('shadow_runner', {
      O: '#070312', S: '#6b21a8', s: '#3b0764', E: '#fde047', C: '#1e1b4b', P: '#090712',
    });
    this._makeZombie('shadow_brute', {
      O: '#070312', S: '#581c87', s: '#3b0764', E: '#c084fc', C: '#312e81', P: '#1e1b4b',
    }, true);
    this._makeZombie('shadow_spitter', {
      O: '#070312', S: '#7e22ce', s: '#4c1d95', E: '#38bdf8', C: '#3b0764', P: '#1e1b4b',
    });

    // 5 Zombie Archetypes
    this._makeZombie('walker', {
      O: '#070b07',
      S: '#65a30d', // rotted green skin
      s: '#3f6212',
      E: '#ef4444', // red eyes
      C: '#44403c', // ragged porter clothes
      P: '#292524',
    });

    this._makeZombie('runner', {
      O: '#0f0507',
      S: '#9f1239', // pale blood-flesh ghoul
      s: '#be123c',
      E: '#fde047',
      C: '#1f2937',
      P: '#111827',
    });

    this._makeZombie('brute', {
      O: '#09090b',
      S: '#4d7c0f',
      s: '#365314',
      E: '#f97316',
      C: '#52525b', // rusted heavy iron plates
      P: '#27272a',
    }, true);

    this._makeZombie('spitter', {
      O: '#090514',
      S: '#84cc16',
      s: '#4d7c0f',
      E: '#d946ef',
      C: '#581c87', // purple plague hood
      P: '#3b0764',
    });

    this._makeZombie('exploder', {
      O: '#140604',
      S: '#ea580c', // unstable glowing ember flesh
      s: '#facc15',
      E: '#ffffff',
      C: '#7c2d12',
      P: '#431407',
    });

    // 5 Stage Bosses
    this._makeWolf('boss_hound', {
      O: '#090406',
      B: '#1c1917',
      b: '#44403c',
      F: '#ef4444', // molten crimson flames
      E: '#fef08a',
    });

    this._makeHumanoid('boss_jailer', {
      O: '#090712',
      H: '#2e1065',
      h: '#6b21a8',
      S: '#71717a',
      E: '#d946ef',
      C: '#3b0764',
      c: '#09090b',
      A: '#c084fc',
      P: '#18181b',
      B: '#09090b',
      W: '#e879f9',
    });

    this._makeBossKorgath();
    this._makeHumanoid('boss_kael', {
      O: '#090406',
      H: '#d6c79c',
      h: '#7f1d1d',
      S: '#cbd5e1',
      E: '#ef4444', // corrupted crimson eyes
      C: '#18181b', // jagged black-ember armor
      c: '#991b1b',
      A: '#f97316',
      P: '#09090b',
      B: '#450a0a',
      W: '#ef4444',
    });
    this._makeHumanoid('boss_vael', {
      O: '#1e1b18',
      H: '#e2e8f0', // floating silver hair
      h: '#ffffff',
      S: '#f8fafc', // porcelain mask
      E: '#facc15', // glowing golden eyes
      C: '#f8fafc', // immaculate white robe
      c: '#eab308', // gold trim
      A: '#fde047',
      P: '#1e293b',
      B: '#ca8a04',
      W: '#fde047',
    });

    // Additional Season Bosses (Season 2 Nyxara, Season 3 Ignis Bone Dragon, Season 5 Architect Core)
    this._makeNyxaraSprite('boss_nyxara', true);

    this._makeWolf('boss_ignis', {
      O: '#09070f',
      B: '#e2e8f0', // bone dragon plates
      b: '#94a3b8',
      F: '#22c55e', // necrotic emerald-purple dragon fire
      E: '#c084fc',
    });

    this._makeHumanoid('boss_architect', {
      O: '#1e1b4b',
      H: '#fde047',
      h: '#ffffff',
      S: '#fef08a',
      E: '#c084fc',
      C: '#a855f7',
      c: '#fde047',
      A: '#38bdf8',
      P: '#4c1d95',
      B: '#facc15',
      W: '#ffffff',
    });
  }

  _makeNyxaraSprite(key = 'nyxara', isBoss = false) {
    // Bespoke Mirror Sorceress: crystal tiara, twin flowing silver-cyan hair locks, flared astral gown & floating mirror prisms!
    const pal = {
      O: '#071120',
      T: isBoss ? '#f472b6' : '#ffffff', // crystal tiara
      t: '#38bdf8',
      H: '#cbd5e1', // silver-ice long hair
      h: '#7dd3fc',
      S: '#f1f5f9', // porcelain skin
      E: isBoss ? '#e879f9' : '#0284c7',
      R: isBoss ? '#311042' : '#0f172a', // midnight astral gown
      r: isBoss ? '#a855f7' : '#0284c7', // gown trim
      G: '#38bdf8', // prism brooch & floating shards
      g: '#e0f2fe',
      B: '#1e293b',
    };
    const frames = [0, 1].map((step) => {
      const c = makeCanvas(20, 20);
      const g = c.getContext('2d');
      const rows = [
        '........tTTt........',
        '......OOtTTtOO......',
        '.....OHhHHHHhHO.....',
         step === 0 ? '.gG..OHSSSSSSHO..Gg.' : '.....OHSSSSSSHO.....',
         step === 0 ? '.Gg.OHhSSEESSHhO.gG.' : '.gG.OHhSSEESSHhO.Gg.',
        '....OHhSSSSSShHO....',
        '....OHHOOOOOOHHO....',
        '...OOHHRrGGrRHHOO...',
        '...OHHRRRRRRRRHHO...',
        '..OSSO.RRRRRR.OSSO..',
        '..OOO.ORrGGrRO.OOO..',
        '.....ORRRRRRRRO.....',
        '....ORRRRRRRRRRO....',
        '....ORrRRRRRRrRO....',
        '...ORrrRRRRRRrrRO...',
        '...OOOOOOOOOOOOOO...',
         step === 0 ? '.....OBBO..OBBO.....' : '......OBBO.OBBO.....',
         step === 0 ? '.....OOOO..OOOO.....' : '......OOOO.OOOO.....',
      ];
      drawGrid(g, rows, pal, 0, 1);
      return c;
    });
    this.cache.set(key, frames);
  }

  _makeDamianSprite(key = 'damian') {
    // Bespoke Rank-S Thunder Paladin: dark swept hair w/ gold circlet, broad white-gold winged pauldrons, crimson cape & huge warhammer!
    const pal = {
      O: '#090d16',
      H: '#1e293b', // dark navy-black swept hair
      h: '#facc15', // electric gold lightning streak & circlet
      S: '#e2b496',
      E: '#38bdf8', // electric cyan eyes
      P: '#f8fafc', // white Rank-S paladin plate
      G: '#eab308', // gold pauldron trim
      C: '#991b1b', // crimson commander cape
      A: '#1d4ed8', // royal blue belt sash
      L: '#334155', // greaves
      B: '#ca8a04', // golden sabatons
      W: '#38bdf8', // thunder warhammer head
      w: '#e2e8f0',
      s: '#78350f', // hammer shaft
    };
    const frames = [0, 1].map((step) => {
      const c = makeCanvas(22, 20);
      const g = c.getContext('2d');
      const rows = [
        '......OOOOOOOO........',
        '.....OHHHHHHHHO.......',
        '.....OHhhHHHHhO..OOOO.',
        '.....OHSSSSSSHO.OWWWWO',
        '.....OSSEESSEEO.OWwwWO',
        '......OSSSSSSO..OWWWWO',
        '...OOOGOOOOOOOGOOOOOO.',
        '..OGGPPPPPPPPPPGGsO...',
        '.OCGPPPGPPPPGPPPGsO...',
        '.OCOOSSPPPPPPSSOOss...',
        '.OCCO..OAAAAO..OO.s...',
        '.OCCO..OPPPPO.....s...',
        '..OO...OLLLLOO....O...',
         step === 0 ? '......OLLO.OLLO.......' : '.......OLLO.OLLO......',
         step === 0 ? '......OBBO.OBBO.......' : '.......OBBO.OBBO......',
         step === 0 ? '......OOOO.OOOO.......' : '.......OOOO.OOOO......',
      ];
      drawGrid(g, rows, pal, 0, 2);
      return c;
    });
    this.cache.set(key, frames);
  }

  _makeHumanoid(key, pal, ponytail = false) {
    const frames = [0, 1].map((step) => {
      const c = makeCanvas(16, 18);
      const g = c.getContext('2d');
      const rows = [
        '....OOOOOOOO....',
        '...OHHHHHHHHO...',
        ponytail ? '..OHhHHHHHHHhOO.' : '..OHhHHHHHHHhO..',
        ponytail ? '..OHSSSSSSSSHOhO' : '..OHSSSSSSSSHO..',
        '..OSSSSSSSSSSO..',
        '..OSSEESSEESSO..',
        '...OSSSSSSSSO...',
        '....OOOOOOOO....',
        '..OOCCCCCCCCOO..',
        '.OCCCccCCccCCCO.',
        '.OACCccccccCCAO.',
        '.OSSOCCCCCCOSSW.',
        '..OO.OOOOOO.OOW.',
        '....OPPPPPPO..W.',
         step === 0 ? '...OPPP..PPPO...' : '....OPP..PPPO...',
         step === 0 ? '...OBBO..OBBO...' : '....OBBO..OBBO..',
         step === 0 ? '...OOOO..OOOO...' : '....OOOO..OOOO..',
      ];
      drawGrid(g, rows, pal, 0, 0);
      return c;
    });
    this.cache.set(key, frames);
  }

  _makeZombie(key, pal, bulky = false) {
    const frames = [0, 1].map((step) => {
      const c = makeCanvas(16, 18);
      const g = c.getContext('2d');
      const rows = bulky ? [
        '...OOOOOOOOOO...',
        '..OSSSSSSSSSSO..',
        '..OSSEESSEESSO..',
        '..OSSSSssSSSSO..',
        '.OOCCCCCCCCCCOO.',
        'OCCCCCCCCCCCCCCO',
        'OCCCCCCCCCCCCCCO',
        'OSSOCCCCCCCCOSSO',
        'OOOOCCCCCCCCOOOO',
        '...OPPPPPPPPO...',
        step === 0 ? '..OPPPP..PPPPO..' : '...OPPP..PPPPO..',
        step === 0 ? '..OOOOO..OOOOO..' : '...OOOO..OOOOO..',
      ] : [
        '....OOOOOOOO....',
        '...OSSSSSSSSO...',
        '...OSSEESEESO...',
        '...OSSSSssSSO...',
        '....OOOOOOOO....',
        '..OOCCCCCCCCOO..',
        '.OSSSSCCCCCCSSO.',
        '.OO..OCCCCCCOO..',
        '.....OPPPPPPO...',
        step === 0 ? '....OPP...PPO...' : '.....OPP.PPO....',
        step === 0 ? '....OOO...OOO...' : '.....OOO.OOO....',
      ];
      drawGrid(g, rows, pal, 0, bulky ? 4 : 5);
      return c;
    });
    this.cache.set(key, frames);
  }

  _makeWolf(key, pal) {
    const frames = [0, 1].map((step) => {
      const c = makeCanvas(20, 16);
      const g = c.getContext('2d');
      const rows = [
        '....FF......FF......',
        '..OOFFOOOO..FFOO....',
        '.OBBBBBBBBOFBBBFO...',
        'OBBEBBBBBBBBBBBBFO..',
        'OBBBBBbbbbBBBBBBBFO.',
        '.OOOOOBBBBBBBBBBBFO.',
        '....OBBBBBBBBBBBBO..',
        '....OBBBOOOOOOBBBO..',
        step === 0 ? '...OBBO......OBBO...' : '....OBBO....OBBO....',
        step === 0 ? '...OOOO......OOOO...' : '....OOOO....OOOO....',
      ];
      drawGrid(g, rows, pal, 0, 4);
      return c;
    });
    this.cache.set(key, frames);
  }

  _makeBossKorgath() {
    const pal = {
      O: '#090406',
      H: '#a16207', // curved horns
      M: '#27272a', // iron helmet & plates
      m: '#52525b',
      E: '#ef4444', // glowing red eyes
      R: '#991b1b', // crimson waist cloth
      F: '#f97316', // molten axe glow
    };
    const frames = [0, 1].map((step) => {
      const c = makeCanvas(20, 20);
      const g = c.getContext('2d');
      const rows = [
        '.OO............OO...',
        'OHHO..OOOOOO..OHHO..',
        '.OHHOMMMMMMMMOHO....',
        '..OOMMMEEEEMMMOO....',
        '....OMMMMMMMMO......',
        '.OOOMMMmmmmMMMOOO...',
        'OMMMMMmFFFFmMMMMMO..',
        'OMMMMMMMMMMMMMMMMOFF',
        'OMMMOOMMMMMMOOMMMOFF',
        '.OOO..OMRRRMO..OOOFF',
        '......OMRRRMO.....FF',
        step === 0 ? '.....OMMO.OMMO......' : '....OMMO...OMMO.....',
        step === 0 ? '.....OOOO.OOOO......' : '....OOOO...OOOO.....',
      ];
      drawGrid(g, rows, pal, 0, 4);
      return c;
    });
    this.cache.set('boss_korgath', frames);
  }

  draw(ctx, key, x, y, scale = 3, flipX = false, animTime = 0, hurtFlash = false, hueDeg = 0) {
    const frames = this.cache.get(key);
    if (!frames) return;
    const frame = frames[Math.floor(animTime * 7) % frames.length];
    const w = frame.width * scale;
    const h = frame.height * scale;

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    // Ground pixel shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(-w * 0.34, h * 0.36, w * 0.68, Math.max(4, scale * 1.6));

    if (flipX) ctx.scale(-1, 1);
    const filters = [];
    if (hueDeg) filters.push(`hue-rotate(${hueDeg}deg) saturate(1.18)`);
    if (hurtFlash) filters.push('brightness(2.6) contrast(1.4)');
    if (filters.length) {
      ctx.filter = filters.join(' ');
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}
