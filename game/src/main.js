import { SoundSystem } from './audio.js';
import { InputController } from './input.js';
import { SpriteBank } from './sprites.js';
import { HEROES, SEASONS, STAGES, SHOP_ITEMS, RELICS, MAX_RUN_LEVEL, MAX_SKILL_SLOTS, MAX_SKILL_STACK } from './data.js';
import { GameEngine } from './engine.js';
import { CoopSession } from './net.js';

const SAVE_KEY = 'peringkat_nol_rpg_save_v2';

function loadSave() {
  const fallback = {
    unlockedStage: 0,
    storyHeroes: ['raka'],
    shards: 0,
    bestWave: 0,
    bestKills: 0,
    playerName: 'Pemburu',
    autoUpgrade: false,
    haptic: true,
    relics: [],
    equippedRelics: [],
    heroGear: {},
    shop: { hp: 0, atk: 0, spd: 0, xp: 0 },
  };
  try {
    const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem('peringkat_nol_rpg_save_v1');
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const unlockedStage = Math.max(0, Math.min(STAGES.length - 1, Number(parsed.unlockedStage) || 0));
    const heroSet = new Set(
      Array.isArray(parsed.storyHeroes) && parsed.storyHeroes.length ? parsed.storyHeroes : ['raka']
    );
    STAGES.forEach((st) => {
      if (st.unlockHero && st.index < unlockedStage) heroSet.add(st.unlockHero);
    });
    const validRelics = new Set(RELICS.map((r) => r.id));
    const ownedRelics = (Array.isArray(parsed.relics) ? parsed.relics : []).filter((id) => validRelics.has(id));
    const equipped = (Array.isArray(parsed.equippedRelics) ? parsed.equippedRelics : [])
      .filter((id) => ownedRelics.includes(id))
      .slice(0, 2);
    const heroGear = {};
    if (parsed.heroGear && typeof parsed.heroGear === 'object') {
      Object.keys(HEROES).forEach((hid) => {
        const g = parsed.heroGear[hid];
        if (g && typeof g === 'object') {
          heroGear[hid] = {
            coins: Math.max(0, Math.floor(Number(g.coins) || 0)),
            maxhp: Math.max(0, Math.min(10, Math.floor(Number(g.maxhp) || 0))),
            atk: Math.max(0, Math.min(10, Math.floor(Number(g.atk) || 0))),
            spd: Math.max(0, Math.min(8, Math.floor(Number(g.spd) || 0))),
          };
        }
      });
    }
    return {
      unlockedStage,
      haptic: parsed.haptic !== false,
      relics: ownedRelics,
      equippedRelics: equipped,
      heroGear,
      storyHeroes: [...heroSet].filter((h) => HEROES[h]),
      shards: Math.max(0, Math.floor(Number(parsed.shards) || 0)),
      bestWave: Math.max(0, Math.floor(Number(parsed.bestWave) || 0)),
      bestKills: Math.max(0, Math.floor(Number(parsed.bestKills) || 0)),
      playerName: typeof parsed.playerName === 'string' && parsed.playerName.trim()
        ? parsed.playerName.trim().slice(0, 12)
        : 'Pemburu',
      autoUpgrade: !!parsed.autoUpgrade,
      shop: {
        hp: Math.max(0, Math.floor(Number(parsed.shop?.hp) || 0)),
        atk: Math.max(0, Math.floor(Number(parsed.shop?.atk) || 0)),
        spd: Math.max(0, Math.floor(Number(parsed.shop?.spd) || 0)),
        xp: Math.max(0, Math.floor(Number(parsed.shop?.xp) || 0)),
      },
    };
  } catch (_) {
    return fallback;
  }
}

function writeSave(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch (_) {}
}

class AppController {
  constructor() {
    this.save = loadSave();
    this.selectedSeason = Math.min(5, Math.floor(this.save.unlockedStage / 10) + 1);
    this.selectedStoryHero = 'raka';
    this.selectedFreeHero = 'raka';
    this.activeRunConfig = null;

    this.canvas = document.getElementById('gameCanvas');
    this.sound = new SoundSystem();
    this.sprites = new SpriteBank();
    this.input = new InputController(this.canvas, this.sound);

    this.coop = new CoopSession({
      onRosterChange: (roster, code, isHost, modeStr) => this._renderCoopLobby(roster, code, isHost, modeStr),
      onStatusChange: (txt) => {
        if (this.el.coopStatusText) this.el.coopStatusText.textContent = txt;
      },
      onMatchStart: (payload) => this._handleCoopMatchStart(payload),
      onWorldSnapshot: (snap) => this.engine.applyWorldSnapshot(snap),
      onClientInput: (peerId, pkt) => this.engine.receiveRemoteInput(peerId, pkt),
      onClientUpgrade: (peerId, upgId) => this.engine.receiveRemoteUpgrade(peerId, upgId),
      onClientShopBuy: (peerId, itemId) => this.engine.receiveRemoteShopBuy(peerId, itemId),
      onCoopSignal: (peerId, sig) => this.engine.receiveCoopSignal(peerId, sig),
      onMatchEnd: (res) => {
        this.engine.stop();
        this.handleStageEnd(res);
      },
      onSessionClosed: () => {
        this.engine.stop();
        this._updateCoopViewState();
        this.backToMenu('coop');
      },
    });

    this.engine = new GameEngine(this.canvas, this.sprites, this.sound, this.input, {
      onHudUpdate: (info) => this.updateHud(info),
      onLevelUpPrompt: (lv, choices, stacks) => this.showLevelUpPrompt(lv, choices, stacks),
      onHideUpgradeBar: () => this.el.coopUpgradeBar?.classList.add('hidden'),
      onShopNear: (info) => this.renderShopPanel(info),
      onUpgradeTimerTick: (sec) => {
        if (this.el.quickUpgTimer) this.el.quickUpgTimer.textContent = `Auto ${sec}d`;
      },
      onStageEnd: (res) => this.handleStageEnd(res),
      onBossUpdate: (boss) => this.updateBossHud(boss),
      onSendNetInput: (pkt) => this.coop.sendInputToHost(pkt),
      onSendUpgradeChoice: (upgId) => this.coop.sendUpgradeChoiceToHost(upgId),
      onSendShopBuy: (itemId) => this.coop.sendShopBuyToHost(itemId),
      onHeroGearSave: (heroId, gear) => this._persistHeroGear(heroId, gear),
      onBroadcastSnapshot: (snap) => this.coop.broadcastSnapshot(snap),
      onBroadcastMatchEnd: (res) => this.coop.broadcastMatchEnd(res),
    });
    this.engine.setAutoUpgrade(this.save.autoUpgrade);
    this.sound.setHaptic(this.save.haptic);

    this.dialogueQueue = [];
    this.dialogueDoneCb = null;
    this._shopMinimized = false;
    this._lastShopInfo = null;

    this.coop.setLoadout(this.save.equippedRelics, this.save.relics, this.save.heroGear);
    this._cacheDom();
    this._bindUiEvents();
    this.renderMenu();
    this._checkDeepLinkRoom();
    this._runBootLoading();
  }

  _cacheDom() {
    this.el = {
      hud: document.getElementById('hud'),
      menuScreen: document.getElementById('menuScreen'),
      tabStory: document.getElementById('tabStory'),
      tabFree: document.getElementById('tabFree'),
      tabCoop: document.getElementById('tabCoop'),
      tabShop: document.getElementById('tabShop'),
      panelStory: document.getElementById('panelStory'),
      panelFree: document.getElementById('panelFree'),
      panelCoop: document.getElementById('panelCoop'),
      panelShop: document.getElementById('panelShop'),

      seasonTabs: document.getElementById('seasonTabs'),
      seasonBanner: document.getElementById('seasonBanner'),
      storyHeroBar: document.getElementById('storyHeroBar'),
      storyStageList: document.getElementById('storyStageList'),

      freeHeroGrid: document.getElementById('freeHeroGrid'),
      freeArenaSelect: document.getElementById('freeArenaSelect'),
      btnStartFree: document.getElementById('btnStartFree'),

      coopNameInput: document.getElementById('coopNameInput'),
      coopHeroSelect: document.getElementById('coopHeroSelect'),
      coopConnectControls: document.getElementById('coopConnectControls'),
      btnCreateRoom: document.getElementById('btnCreateRoom'),
      coopCodeInput: document.getElementById('coopCodeInput'),
      btnJoinRoom: document.getElementById('btnJoinRoom'),
      coopLobbyBox: document.getElementById('coopLobbyBox'),
      lobbyRoomCode: document.getElementById('lobbyRoomCode'),
      btnCopyInvite: document.getElementById('btnCopyInvite'),
      btnLeaveRoom: document.getElementById('btnLeaveRoom'),
      coopStatusText: document.getElementById('coopStatusText'),
      coopRosterGrid: document.getElementById('coopRosterGrid'),
      coopHostControls: document.getElementById('coopHostControls'),
      coopModeSelect: document.getElementById('coopModeSelect'),
      btnStartCoopMatch: document.getElementById('btnStartCoopMatch'),
      coopClientWaitMsg: document.getElementById('coopClientWaitMsg'),
      coopClientModeBadge: document.getElementById('coopClientModeBadge'),
      btnCoopReady: document.getElementById('btnCoopReady'),
      coopPartyHud: document.getElementById('coopPartyHud'),
      coopQuickBar: document.getElementById('coopQuickBar'),
      btnCoopPing: document.getElementById('btnCoopPing'),
      btnCoopHelp: document.getElementById('btnCoopHelp'),
      btnCoopEmote: document.getElementById('btnCoopEmote'),
      btnCoopRally: document.getElementById('btnCoopRally'),
      rotateOverlay: document.getElementById('rotateOverlay'),
      btnLockLandscape: document.getElementById('btnLockLandscape'),
      btnDismissRotate: document.getElementById('btnDismissRotate'),
      loadingScreen: document.getElementById('loadingScreen'),
      loadingTitle: document.getElementById('loadingTitle'),
      loadingFill: document.getElementById('loadingFill'),
      loadingPct: document.getElementById('loadingPct'),
      loadingStatus: document.getElementById('loadingStatus'),
      loadingTip: document.getElementById('loadingTip'),

      shopShardCount: document.getElementById('shopShardCount'),
      shopGrid: document.getElementById('shopGrid'),
      btnResetSave: document.getElementById('btnResetSave'),

      hudPortrait: document.getElementById('hudPortrait'),
      hudHeroName: document.getElementById('hudHeroName'),
      hudLevelBadge: document.getElementById('hudLevelBadge'),
      hudHpFill: document.getElementById('hudHpFill'),
      hudHpText: document.getElementById('hudHpText'),
      hudXpFill: document.getElementById('hudXpFill'),
      hudXpText: document.getElementById('hudXpText'),
      hudFeverFill: document.getElementById('hudFeverFill'),
      hudFeverText: document.getElementById('hudFeverText'),
      hudComboBadge: document.getElementById('hudComboBadge'),
      btnAutoUpg: document.getElementById('btnAutoUpg'),
      hudStageTitle: document.getElementById('hudStageTitle'),
      hudObjective: document.getElementById('hudObjective'),
      hudCoins: document.getElementById('hudCoins'),
      hudShards: document.getElementById('hudShards'),
      hudBuffStrip: document.getElementById('hudBuffStrip'),
      shopPanel: document.getElementById('shopPanel'),
      btnSound: document.getElementById('btnSound'),
      btnHaptic: document.getElementById('btnHaptic'),
      relicGrid: document.getElementById('relicGrid'),
      relicSlotInfo: document.getElementById('relicSlotInfo'),
      btnPause: document.getElementById('btnPause'),

      coopUpgradeBar: document.getElementById('coopUpgradeBar'),
      quickUpgLabel: document.getElementById('quickUpgLabel'),
      quickUpgTimer: document.getElementById('quickUpgTimer'),
      coopUpgradeBtns: document.getElementById('coopUpgradeBtns'),

      iconAttack: document.getElementById('iconAttack'),
      iconSkill: document.getElementById('iconSkill'),
      labelSkill: document.getElementById('labelSkill'),
      iconUlti: document.getElementById('iconUlti'),
      labelUlti: document.getElementById('labelUlti'),
      cdDash: document.getElementById('cdDash'),
      cdSkill: document.getElementById('cdSkill'),
      cdUlti: document.getElementById('cdUlti'),

      bossHud: document.getElementById('bossHud'),
      bossPortrait: document.getElementById('bossPortrait'),
      bossName: document.getElementById('bossName'),
      bossHpFill: document.getElementById('bossHpFill'),
      bossHpText: document.getElementById('bossHpText'),

      dialogueModal: document.getElementById('dialogueModal'),
      dlgPortrait: document.getElementById('dlgPortrait'),
      dlgSpeaker: document.getElementById('dlgSpeaker'),
      dlgText: document.getElementById('dlgText'),
      btnNextDlg: document.getElementById('btnNextDlg'),
      btnSkipDlg: document.getElementById('btnSkipDlg'),

      levelUpModal: document.getElementById('levelUpModal'),
      lvupTitle: document.getElementById('lvupTitle'),
      upgradeCards: document.getElementById('upgradeCards'),

      resultModal: document.getElementById('resultModal'),
      resultBadge: document.getElementById('resultBadge'),
      resultTitle: document.getElementById('resultTitle'),
      resultDesc: document.getElementById('resultDesc'),
      resultStats: document.getElementById('resultStats'),
      btnResume: document.getElementById('btnResume'),
      btnNextStage: document.getElementById('btnNextStage'),
      btnRetry: document.getElementById('btnRetry'),
      btnBackMenu: document.getElementById('btnBackMenu'),
    };
    this.el.coopNameInput.value = this.save.playerName || 'Pemburu';
  }

  switchTab(tab) {
    this.sound.unlock();
    const map = {
      story: [this.el.tabStory, this.el.panelStory],
      free: [this.el.tabFree, this.el.panelFree],
      coop: [this.el.tabCoop, this.el.panelCoop],
      shop: [this.el.tabShop, this.el.panelShop],
    };
    Object.values(map).forEach(([b, p]) => {
      b.classList.remove('active');
      p.classList.add('hidden');
    });
    const chosen = map[tab] || map.story;
    chosen[0].classList.add('active');
    chosen[1].classList.remove('hidden');
    this.renderMenu();
  }

  _bindUiEvents() {
    this.el.tabStory.addEventListener('click', () => this.switchTab('story'));
    this.el.tabFree.addEventListener('click', () => this.switchTab('free'));
    this.el.tabCoop.addEventListener('click', () => this.switchTab('coop'));
    this.el.tabShop.addEventListener('click', () => this.switchTab('shop'));

    this.el.btnStartFree.addEventListener('click', () => {
      const stageIdx = Number(this.el.freeArenaSelect.value) || 0;
      this.launchGame({ mode: 'free', stageIndex: stageIdx, heroId: this.selectedFreeHero });
    });

    // Co-op Lobby bindings
    this.el.coopNameInput.addEventListener('change', () => {
      this.save.playerName = this.el.coopNameInput.value.trim().slice(0, 12) || 'Pemburu';
      writeSave(this.save);
    });

    this.el.coopHeroSelect.addEventListener('change', () => {
      this.coop.updateSelfHero(this.el.coopHeroSelect.value);
    });

    this.el.coopModeSelect.addEventListener('change', () => {
      if (this.coop.active && this.coop.isHost) {
        this.coop.setHostMode(this.el.coopModeSelect.value);
      }
    });

    this.el.btnCoopReady.addEventListener('click', () => {
      const ready = this.coop.toggleSelfReady();
      this.el.btnCoopReady.textContent = ready ? '✅ SIAP! (KLIK BATAL)' : '⏳ KLIK SIAP MABAR';
      this.el.btnCoopReady.classList.toggle('ready-on', ready);
    });

    this.el.btnCoopPing.addEventListener('click', () => this.coop.sendCoopSignal({ kind: 'ping', text: '📍 SINI!', color: '#fde047' }));
    this.el.btnCoopHelp.addEventListener('click', () => this.coop.sendCoopSignal({ kind: 'ping', text: '🆘 TOLONG!', color: '#ef4444' }));
    this.el.btnCoopEmote.addEventListener('click', () => this.coop.sendCoopSignal({ kind: 'emote', text: '⚡ GAS!' }));
    this.el.btnCoopRally.addEventListener('click', () => this.coop.sendCoopSignal({ kind: 'rally' }));

    this.el.btnLockLandscape.addEventListener('click', async () => {
      await this._tryLandscapeLock();
      this._syncRotateOverlay();
    });
    this.el.btnDismissRotate.addEventListener('click', () => {
      this._dismissRotateForRun = true;
      this.el.rotateOverlay.classList.add('hidden');
    });
    window.addEventListener('resize', () => this._syncRotateOverlay());
    window.addEventListener('orientationchange', () => setTimeout(() => this._syncRotateOverlay(), 120));

    this.el.btnCreateRoom.addEventListener('click', async () => {
      const name = this.el.coopNameInput.value.trim() || 'Host';
      const heroId = this.el.coopHeroSelect.value || 'raka';
      this.save.playerName = name;
      writeSave(this.save);
      this.coop.setLoadout(this.save.equippedRelics, this.save.relics, this.save.heroGear);
      await this.coop.createRoom(name, heroId);
      this._updateCoopViewState();
    });

    this.el.btnJoinRoom.addEventListener('click', async () => {
      const code = this.el.coopCodeInput.value.trim().toUpperCase();
      const name = this.el.coopNameInput.value.trim() || 'Rekan';
      const heroId = this.el.coopHeroSelect.value || 'mina';
      this.save.playerName = name;
      writeSave(this.save);
      this.coop.setLoadout(this.save.equippedRelics, this.save.relics, this.save.heroGear);
      await this.coop.joinRoom(code, name, heroId);
      this._updateCoopViewState();
    });

    this.el.btnLeaveRoom.addEventListener('click', () => {
      this.coop.leaveRoom();
      if (this.el.btnCoopReady) {
        this.el.btnCoopReady.textContent = '⏳ KLIK SIAP MABAR';
        this.el.btnCoopReady.classList.remove('ready-on');
      }
      this._updateCoopViewState();
    });

    this.el.btnCopyInvite.addEventListener('click', async () => {
      const url = `${window.location.origin}${window.location.pathname}?room=${this.coop.roomCode}`;
      try {
        await navigator.clipboard.writeText(url);
        this.el.btnCopyInvite.textContent = '✅ Link Tersalin!';
      } catch (_) {
        this.el.btnCopyInvite.textContent = `Kode: ${this.coop.roomCode}`;
      }
      setTimeout(() => {
        this.el.btnCopyInvite.textContent = '📋 Salin Link Invite';
      }, 2200);
    });

    this.el.btnStartCoopMatch.addEventListener('click', () => {
      if (!this.coop.active || !this.coop.isHost) return;
      const notReady = this.coop.roster.filter((r) => !r.isHost && !r.ready);
      if (notReady.length > 0 && !this._confirmForceStart) {
        this._confirmForceStart = true;
        this.el.coopStatusText.textContent = `⏳ ${notReady.map((r) => r.name).join(', ')} belum Siap! Klik Mulai lagi untuk mulai langsung.`;
        setTimeout(() => { this._confirmForceStart = false; }, 3500);
        return;
      }
      this._confirmForceStart = false;
      const val = this.el.coopModeSelect.value || 'story:0';
      const [mode, idxStr] = val.split(':');
      this.coop.hostStartMatch({
        mode: mode === 'free' ? 'free' : 'story',
        stageIndex: Number(idxStr) || 0,
      });
    });

    this.el.btnResetSave.addEventListener('click', () => {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem('peringkat_nol_rpg_save_v1');
      this.save = loadSave();
      this.selectedSeason = 1;
      this.selectedStoryHero = 'raka';
      this.renderMenu();
    });

    this.el.btnSound.addEventListener('click', () => {
      const muted = this.sound.toggleMute();
      this.el.btnSound.textContent = muted ? '🔇' : '🔊';
    });

    this.el.btnHaptic.textContent = this.save.haptic ? '📳' : '📴';
    this.el.btnHaptic.addEventListener('click', () => {
      this.save.haptic = this.sound.toggleHaptic();
      this.el.btnHaptic.textContent = this.save.haptic ? '📳' : '📴';
      writeSave(this.save);
    });

    this.el.btnAutoUpg.addEventListener('click', () => {
      this.save.autoUpgrade = !this.save.autoUpgrade;
      writeSave(this.save);
      this._syncAutoUpgBtn();
      this.engine.setAutoUpgrade(this.save.autoUpgrade);
    });
    this._syncAutoUpgBtn();

    this.el.btnPause.addEventListener('click', () => {
      if (!this.engine.running || this.engine.upgrading || this.engine.inCutscene) return;
      if (this.engine.isCoop) {
        this.backToMenu('coop');
        return;
      }
      this.openPauseModal();
    });

    this.el.btnResume.addEventListener('click', () => {
      this.el.resultModal.classList.add('hidden');
      this.engine.setPaused(false);
    });

    this.el.btnRetry.addEventListener('click', () => {
      this.el.resultModal.classList.add('hidden');
      if (this.coop.active) {
        if (this.coop.isHost && this.activeRunConfig) {
          this.coop.hostStartMatch({
            mode: this.activeRunConfig.mode,
            stageIndex: this.activeRunConfig.stageIndex,
          });
        } else {
          this.backToMenu('coop');
        }
        return;
      }
      if (this.activeRunConfig) this.launchGame(this.activeRunConfig);
    });

    this.el.btnNextStage.addEventListener('click', () => {
      this.el.resultModal.classList.add('hidden');
      if (!this.activeRunConfig) return;
      const nextIdx = Math.min(STAGES.length - 1, this.activeRunConfig.stageIndex + 1);
      this.selectedSeason = STAGES[nextIdx].season;
      if (this.coop.active && this.coop.isHost) {
        this.coop.hostStartMatch({ mode: 'story', stageIndex: nextIdx });
      } else {
        this.launchGame({ mode: 'story', stageIndex: nextIdx, heroId: this.selectedStoryHero });
      }
    });

    this.el.btnBackMenu.addEventListener('click', () => {
      this.backToMenu(this.coop.active ? 'coop' : 'story');
    });

    this.el.btnNextDlg.addEventListener('click', () => this._advanceDialogue());
    this.el.shopPanel?.addEventListener('pointerdown', (e) => {
      const toggleBtn = e.target.closest('[data-shop-toggle]');
      if (toggleBtn) {
        e.preventDefault();
        e.stopPropagation();
        this._shopMinimized = toggleBtn.dataset.shopToggle === 'min';
        this.renderShopPanel(this._lastShopInfo);
        return;
      }
      const b = e.target.closest('[data-shop]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      this.engine.buyShopItem(b.dataset.shop);
    });
    this.el.btnSkipDlg.addEventListener('click', () => {
      this.dialogueQueue = [];
      this._advanceDialogue();
    });
  }

  _checkDeepLinkRoom() {
    try {
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room');
      if (room && room.trim().length >= 3) {
        this.el.coopCodeInput.value = room.trim().toUpperCase();
        this.switchTab('coop');
      }
    } catch (_) {}
  }

  _isMobileTouchDevice() {
    return window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.screen?.width || 999, window.screen?.height || 999) <= 640;
  }

  async _tryLandscapeLock() {
    if (!this._isMobileTouchDevice()) return;
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch (_) {}
    try {
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch (_) {}
  }

  _exitLandscapeLock() {
    try { screen.orientation?.unlock?.(); } catch (_) {}
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) {}
  }

  _syncRotateOverlay() {
    if (!this.el?.rotateOverlay) return;
    const inGame = !this.el.hud.classList.contains('hidden') && this.engine.running;
    const isPortrait = window.innerHeight > window.innerWidth;
    const show = inGame && this._isMobileTouchDevice() && isPortrait && !this._dismissRotateForRun;
    this.el.rotateOverlay.classList.toggle('hidden', !show);
  }

  backToMenu(tab = 'story') {
    this.engine.stop();
    this.renderShopPanel(null);
    this.sound.stopBgm();
    this.el.resultModal.classList.add('hidden');
    this.el.levelUpModal.classList.add('hidden');
    this.el.coopUpgradeBar.classList.add('hidden');
    this.el.dialogueModal.classList.add('hidden');
    this.el.hud.classList.add('hidden');
    this.el.rotateOverlay.classList.add('hidden');
    this._dismissRotateForRun = false;
    this._exitLandscapeLock();
    this.el.menuScreen.classList.remove('hidden');
    this.switchTab(tab);
  }

  _updateCoopViewState() {
    if (this.coop.active) {
      this.el.coopConnectControls.classList.add('hidden');
      this.el.coopLobbyBox.classList.remove('hidden');
      this.el.lobbyRoomCode.textContent = this.coop.roomCode;
      if (this.coop.isHost) {
        this.el.coopHostControls.classList.remove('hidden');
        this.el.coopClientWaitMsg.classList.add('hidden');
        this._populateCoopStageSelect();
      } else {
        this.el.coopHostControls.classList.add('hidden');
        this.el.coopClientWaitMsg.classList.remove('hidden');
      }
    } else {
      this.el.coopConnectControls.classList.remove('hidden');
      this.el.coopLobbyBox.classList.add('hidden');
    }
  }

  _populateCoopStageSelect() {
    const prevVal = this.el.coopModeSelect.value;
    this.el.coopModeSelect.innerHTML = '';

    const grpStory = document.createElement('optgroup');
    grpStory.label = '📖 MODE STORY (Buka Chapter & Hero Bersama)';
    for (let i = 0; i <= this.save.unlockedStage; i++) {
      const st = STAGES[i];
      const opt = document.createElement('option');
      opt.value = `story:${st.index}`;
      opt.textContent = `Story ${st.num}: ${st.name}`;
      if (!prevVal && i === this.save.unlockedStage) opt.selected = true;
      grpStory.appendChild(opt);
    }
    this.el.coopModeSelect.appendChild(grpStory);

    const grpFree = document.createElement('optgroup');
    grpFree.label = '⚔️ LANGSUNG MAIN (Endless Labirin Bebas)';
    SEASONS.forEach((s) => {
      const stIdx = (s.id - 1) * 10;
      const opt = document.createElement('option');
      opt.value = `free:${stIdx}`;
      opt.textContent = `Langsung Main • Labirin ${s.label} (${s.title})`;
      grpFree.appendChild(opt);
    });
    this.el.coopModeSelect.appendChild(grpFree);

    if (prevVal && Array.from(this.el.coopModeSelect.options).some((o) => o.value === prevVal)) {
      this.el.coopModeSelect.value = prevVal;
    }
    if (this.coop.active && this.coop.isHost) {
      this.coop.selectedMode = this.el.coopModeSelect.value || 'story:0';
    }
  }

  _persistHeroGear(heroId, gear) {
    if (!heroId || !HEROES[heroId] || !gear) return;
    if (!this.save.heroGear) this.save.heroGear = {};
    this.save.heroGear[heroId] = {
      coins: Math.max(0, Math.floor(Number(gear.coins) || 0)),
      maxhp: Math.max(0, Math.min(10, Math.floor(Number(gear.maxhp) || 0))),
      atk: Math.max(0, Math.min(10, Math.floor(Number(gear.atk) || 0))),
      spd: Math.max(0, Math.min(8, Math.floor(Number(gear.spd) || 0))),
    };
    writeSave(this.save);
    this.coop.setLoadout(this.save.equippedRelics, this.save.relics, this.save.heroGear);
  }

  _formatHeroGearBadge(heroId) {
    const g = this.save.heroGear?.[heroId];
    if (!g) return '';
    const parts = [];
    if (g.coins > 0) parts.push(`🪙${g.coins}`);
    if (g.maxhp > 0) parts.push(`🛡️+${g.maxhp * 22}`);
    if (g.atk > 0) parts.push(`⚔️+${g.atk * 8}%`);
    if (g.spd > 0) parts.push(`⚡+${g.spd * 6}%`);
    return parts.join(' ');
  }

  _describeCoopMode(modeStr = 'story:0') {
    const [m, idxStr] = String(modeStr).split(':');
    const idx = Number(idxStr) || 0;
    const st = STAGES[idx] || STAGES[0];
    if (m === 'free') {
      const s = SEASONS[st.season - 1] || SEASONS[0];
      return `Endless Labirin • ${s.label} (${s.title})`;
    }
    return `Story ${st.num}: ${st.name}`;
  }

  _renderCoopLobby(roster, code, isHost, modeStr = null) {
    this._updateCoopViewState();
    this.el.lobbyRoomCode.textContent = code || '-----';
    if (!isHost && this.el.coopClientModeBadge) {
      this.el.coopClientModeBadge.textContent = `Mode Host: ${this._describeCoopMode(modeStr || this.coop.selectedMode)}`;
    }
    if (!isHost && this.el.btnCoopReady) {
      this.el.btnCoopReady.textContent = this.coop.selfReady ? '✅ SIAP! (KLIK BATAL)' : '⏳ KLIK SIAP MABAR';
      this.el.btnCoopReady.classList.toggle('ready-on', !!this.coop.selfReady);
    }

    const HUES = [0, 150, 230, 310];
    const heroSeen = {};
    this.el.coopRosterGrid.innerHTML = '';
    roster.forEach((r) => {
      const h = HEROES[r.heroId] || HEROES.raka;
      const skinIdx = heroSeen[h.id] || 0;
      heroSeen[h.id] = skinIdx + 1;
      const hue = HUES[skinIdx % HUES.length];
      const readyTxt = r.isHost ? '👑 HOST' : r.ready ? '✅ SIAP' : '⏳ BELUM';
      const readyColor = (r.isHost || r.ready) ? '#4ade80' : '#fca5a5';
      const slot = document.createElement('div');
      slot.className = 'roster-slot';
      slot.innerHTML = `
        <img src="${h.portrait}" alt="${h.name}" style="${hue ? `filter:hue-rotate(${hue}deg) saturate(1.2);` : ''}" />
        <div>
          <div style="font-size:12px;font-weight:900;color:#fde047;">
            ${r.name} <span style="font-size:10px;color:${readyColor};">${readyTxt}</span>
          </div>
          <div style="font-size:10px;color:#38bdf8;">${h.name}${skinIdx > 0 ? ` • 🎨 Skin #${skinIdx + 1}` : ''}</div>
          <div style="font-size:9px;color:#cbd5e1;">🏺 Pusaka: ${(r.relics || []).length}/2${r.gear && (r.gear.maxhp || r.gear.atk || r.gear.spd || r.gear.coins) ? ` • 🪙${r.gear.coins || 0} Gear Lv.${(r.gear.maxhp || 0) + (r.gear.atk || 0) + (r.gear.spd || 0)}` : ''}</div>
        </div>
      `;
      this.el.coopRosterGrid.appendChild(slot);
    });

    const takenBy = {};
    roster.forEach((r) => {
      if (r.id !== this.coop.selfId) takenBy[r.heroId] = r.name;
    });
    Array.from(this.el.coopHeroSelect.options).forEach((opt) => {
      const h = HEROES[opt.value];
      if (!h) return;
      opt.textContent = takenBy[h.id]
        ? `${h.name} (${h.role}) [Dipakai ${takenBy[h.id]} → Skin Beda]`
        : `${h.name} (${h.role})`;
    });

    if (isHost) this._populateCoopStageSelect();
  }

  _handleCoopMatchStart(payload) {
    const me = payload.roster?.find((r) => r.id === this.coop.selfId);
    const myHeroId = me?.heroId || this.el.coopHeroSelect.value || 'raka';
    this.launchGame({
      mode: payload.mode || 'story',
      stageIndex: Number(payload.stageIndex) || 0,
      heroId: myHeroId,
      coop: {
        isHost: this.coop.isHost,
        selfId: this.coop.selfId,
        roster: payload.roster || [],
      },
    });
  }

  renderMenu() {
    // 1. 5-Season Selector Tabs
    this.el.seasonTabs.innerHTML = '';
    SEASONS.forEach((s) => {
      const firstStageIdx = (s.id - 1) * 10;
      const seasonUnlocked = this.save.unlockedStage >= firstStageIdx;
      const clearedInSeason = Math.max(0, Math.min(10, this.save.unlockedStage - firstStageIdx));
      const btn = document.createElement('button');
      btn.className = `season-pill ${this.selectedSeason === s.id ? 'active' : ''} ${!seasonUnlocked ? 'locked-season' : ''}`;
      btn.innerHTML = `${s.label} ${seasonUnlocked ? `(${clearedInSeason}/10)` : '🔒'}`;
      btn.addEventListener('click', () => {
        this.selectedSeason = s.id;
        this.renderMenu();
      });
      this.el.seasonTabs.appendChild(btn);
    });

    const curSeason = SEASONS[this.selectedSeason - 1] || SEASONS[0];
    this.el.seasonBanner.innerHTML = `
      <strong>${curSeason.label}: ${curSeason.title} (${curSeason.episodes})</strong><br/>
      <span>${curSeason.summary}</span>
    `;

    // Story Hero Selector (starts with Raka, unlocks Mina Ch.4, Garan Ch.8, Kael Ch.20)
    if (!this.save.storyHeroes.includes(this.selectedStoryHero)) {
      this.selectedStoryHero = 'raka';
    }
    this.el.storyHeroBar.innerHTML = `<span>Pilih Hero (8 total):</span>`;
    Object.values(HEROES).forEach((h) => {
      const owned = this.save.storyHeroes.includes(h.id);
      const chip = document.createElement('button');
      chip.className = `story-hero-chip ${this.selectedStoryHero === h.id ? 'active' : ''} ${owned ? '' : 'locked'}`;
      if (owned) {
        const gTxt = this._formatHeroGearBadge(h.id);
        chip.textContent = `${h.attackIcon} ${h.name}${gTxt ? ` (${gTxt})` : ''}`;
        chip.addEventListener('click', () => {
          this.selectedStoryHero = h.id;
          this.renderMenu();
        });
      } else {
        chip.textContent = `🔒 ${h.name} (${h.unlockSeason || '?'})`;
        chip.disabled = true;
      }
      this.el.storyHeroBar.appendChild(chip);
    });

    // 10 Chapters of the Selected Season
    this.el.storyStageList.innerHTML = '';
    const seasonStages = STAGES.filter((st) => st.season === this.selectedSeason);
    seasonStages.forEach((st) => {
      const unlocked = st.index <= this.save.unlockedStage;
      const cleared = st.index < this.save.unlockedStage;
      const card = document.createElement('div');
      card.className = `stage-card ${unlocked ? 'unlocked' : 'locked'}`;
      card.innerHTML = `
        <img src="${st.portrait}" alt="${st.name}" />
        <div class="stage-info">
          <span class="stage-num">${st.num} ${cleared ? '✅ SELESAI' : unlocked ? '• TERBUKA' : '🔒 TERKUNCI'}</span>
          <div class="stage-name">${st.name}</div>
          <div class="stage-boss">${st.bossLabel}</div>
        </div>
      `;
      if (unlocked) {
        card.addEventListener('click', () => {
          this.launchGame({ mode: 'story', stageIndex: st.index, heroId: this.selectedStoryHero });
        });
      }
      this.el.storyStageList.appendChild(card);
    });

    // 2. Free Play Heroes
    this.el.freeHeroGrid.innerHTML = '';
    Object.values(HEROES).forEach((h) => {
      const card = document.createElement('div');
      card.className = `hero-select-card ${this.selectedFreeHero === h.id ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="hero-card-top">
          <img src="${h.portrait}" alt="${h.name}" />
          <div>
            <strong>${h.name}</strong>
            <div class="hero-role">${h.role}</div>
            <div style="font-size:10px;color:#fde047;">HP ${h.baseHp} • ATK ${h.baseAtk}</div>
            ${this._formatHeroGearBadge(h.id) ? `<div style="font-size:9px;color:#4ade80;font-weight:900;margin-top:2px;">💾 ${this._formatHeroGearBadge(h.id)}</div>` : ''}
          </div>
        </div>
        <div class="hero-stats-mini">${h.desc}</div>
      `;
      card.addEventListener('click', () => {
        this.selectedFreeHero = h.id;
        this.renderMenu();
      });
      this.el.freeHeroGrid.appendChild(card);
    });

    // 3. Co-op state
    this._updateCoopViewState();

    // 4. Soul Shop
    this.el.shopShardCount.textContent = `◆ ${this.save.shards}`;
    this.el.shopGrid.innerHTML = '';
    SHOP_ITEMS.forEach((item) => {
      const lv = this.save.shop[item.id] || 0;
      const maxed = lv >= item.maxLv;
      const cost = item.baseCost + lv * item.costStep;
      const canBuy = !maxed && this.save.shards >= cost;
      const card = document.createElement('div');
      card.className = 'shop-card';
      card.innerHTML = `
        <div>
          <h4>${item.name} (Lv.${lv}/${item.maxLv})</h4>
          <p>${item.desc}</p>
        </div>
        <button class="${canBuy ? 'primary-btn' : 'ghost-btn'}" ${!canBuy ? 'disabled' : ''} style="width:100%;padding:7px;">
          ${maxed ? 'MAX LEVEL' : `BELI • ◆ ${cost}`}
        </button>
      `;
      const btn = card.querySelector('button');
      if (canBuy) {
        btn.addEventListener('click', () => {
          this.save.shards -= cost;
          this.save.shop[item.id] = lv + 1;
          writeSave(this.save);
          this.sound.playLevelUp();
          this.renderMenu();
        });
      }
      this.el.shopGrid.appendChild(card);
    });

    // 5. Koleksi Pusaka Bos (max 2 dipasang)
    this._renderRelicGrid();

    // 6. Co-op hero select (8 hero)
    if (this.el.coopHeroSelect.options.length !== Object.keys(HEROES).length) {
      const cur = this.el.coopHeroSelect.value || 'raka';
      this.el.coopHeroSelect.innerHTML = Object.values(HEROES)
        .map((h) => `<option value="${h.id}">${h.name} (${h.role})</option>`)
        .join('');
      this.el.coopHeroSelect.value = HEROES[cur] ? cur : 'raka';
    }
  }

  _renderRelicGrid() {
    const eq = this.save.equippedRelics;
    this.el.relicSlotInfo.textContent = `Terpasang ${eq.length}/2 • Dimiliki ${this.save.relics.length}/${RELICS.length}`;
    this.el.relicGrid.innerHTML = '';
    RELICS.forEach((r) => {
      const owned = this.save.relics.includes(r.id);
      const on = eq.includes(r.id);
      const card = document.createElement('div');
      card.className = `shop-card relic-card ${owned ? '' : 'relic-locked'} ${on ? 'relic-on' : ''}`;
      card.innerHTML = `
        <div>
          <h4>${owned ? r.icon : '🔒'} ${owned ? r.name : '???'}</h4>
          <p>${owned ? r.desc : r.source}</p>
        </div>
        <button class="${owned ? (on ? 'secondary-btn' : 'primary-btn') : 'ghost-btn'}" ${owned ? '' : 'disabled'} style="width:100%;padding:7px;">
          ${owned ? (on ? 'LEPAS' : 'PASANG') : 'TERKUNCI'}
        </button>`;
      if (owned) {
        card.querySelector('button').addEventListener('click', () => {
          if (on) {
            this.save.equippedRelics = eq.filter((id) => id !== r.id);
          } else if (eq.length < 2) {
            this.save.equippedRelics = [...eq, r.id];
          } else {
            this.save.equippedRelics = [eq[1], r.id];
          }
          writeSave(this.save);
          this.coop.setLoadout(this.save.equippedRelics, this.save.relics, this.save.heroGear);
          this.sound.hapticTap();
          this.renderMenu();
        });
      }
      this.el.relicGrid.appendChild(card);
    });
  }

  _runBootLoading() {
    const scr = this.el.loadingScreen;
    if (!scr) return;
    const tips = [
      '💡 Tip: Tembak gerbang merah di koridor agar berubah jadi buff hijau!',
      '💡 Tip: Injak lingkaran ungu (◐) dari Jenderal Elite untuk Ekstrak Bayangan!',
      '💡 Tip: Kalahkan Bos Season untuk mendapatkan Pusaka Permanen!',
      '💡 Tip: Di mode Co-op, dekati rekan yang tumbang untuk me-Revive!',
    ];
    this.el.loadingTip.textContent = tips[Math.floor(Math.random() * tips.length)];

    const urls = [...new Set(Object.values(HEROES).map((h) => h.portrait))];
    let loaded = 0;
    const setProg = (pct, msg) => {
      const p = Math.min(100, Math.max(0, Math.round(pct)));
      this.el.loadingFill.style.width = `${p}%`;
      this.el.loadingPct.textContent = `${p}%`;
      if (msg) this.el.loadingStatus.textContent = msg;
    };

    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      setProg(100, 'Sistem Eclipse Siap!');
      setTimeout(() => {
        scr.classList.add('fade-out');
        setTimeout(() => {
          scr.classList.add('hidden');
          scr.classList.remove('fade-out');
        }, 280);
      }, 150);
    };

    setProg(18, 'Memuat potret & sprite 16-bit...');
    urls.forEach((src) => {
      const img = new Image();
      const step = () => {
        loaded++;
        setProg(18 + (loaded / urls.length) * 78, `Memuat aset (${loaded}/${urls.length})...`);
        if (loaded >= urls.length) done();
      };
      img.onload = step;
      img.onerror = step;
      img.src = src;
    });
    setTimeout(done, 1100);
  }

  _showDungeonTransition(stageLabel) {
    const scr = this.el.loadingScreen;
    if (!scr) return;
    const tips = [
      '💡 Tip: Cek Ruang Pusaka di samping sebelum melawan Bos!',
      '💡 Tip: Gunakan tombol 🧲 Tarik Tim jika rekan Co-op tertinggal!',
      '💡 Tip: Level 3 upgrade mengaktifkan Evolusi Senjata!',
    ];
    this.el.loadingTitle.textContent = stageLabel;
    this.el.loadingStatus.textContent = 'Memasuki Labirin Dungeon...';
    this.el.loadingTip.textContent = tips[Math.floor(Math.random() * tips.length)];
    this.el.loadingFill.style.width = '30%';
    this.el.loadingPct.textContent = '30%';
    scr.classList.remove('hidden', 'fade-out');
    requestAnimationFrame(() => {
      this.el.loadingFill.style.width = '100%';
      this.el.loadingPct.textContent = '100%';
    });
    setTimeout(() => {
      scr.classList.add('fade-out');
      setTimeout(() => {
        scr.classList.add('hidden');
        scr.classList.remove('fade-out');
      }, 240);
    }, 340);
  }

  launchGame(cfg) {
    this.sound.unlock();
    this.sound.startBgm();
    this.activeRunConfig = cfg;

    const hero = HEROES[cfg.heroId] || HEROES.raka;
    this.el.hudPortrait.src = hero.portrait;
    this.el.hudHeroName.textContent = hero.name;
    this.el.iconAttack.textContent = hero.attackIcon;
    this.el.iconSkill.textContent = hero.skillIcon;
    this.el.labelSkill.textContent = hero.skillName;
    this.el.iconUlti.textContent = hero.ultiIcon;
    this.el.labelUlti.textContent = hero.ultiName;
    this.el.btnPause.textContent = cfg.coop ? '🚪' : '⏸';

    this.el.menuScreen.classList.add('hidden');
    this.el.resultModal.classList.add('hidden');
    this.el.levelUpModal.classList.add('hidden');
    this.el.coopUpgradeBar.classList.add('hidden');
    this.el.coopQuickBar?.classList.toggle('hidden', !cfg.coop);
    this.el.coopPartyHud?.classList.toggle('hidden', !cfg.coop);
    this.el.btnCoopRally?.classList.toggle('hidden', !(cfg.coop && cfg.coop.isHost));
    this.el.hud.classList.remove('hidden');
    this._dismissRotateForRun = false;
    this._tryLandscapeLock().finally(() => this._syncRotateOverlay());
    const stInfo = STAGES[cfg.stageIndex] || STAGES[0];
    this._showDungeonTransition(cfg.mode === 'free' ? `LABIRIN ${stInfo.num.split('•')[0].trim()}` : `${stInfo.num}: ${stInfo.name}`);

    this._shopMinimized = false;
    this.renderShopPanel(null);
    this.engine.startRun({
      mode: cfg.mode,
      stageIndex: cfg.stageIndex,
      heroId: hero.id,
      shopLevels: this.save.shop,
      equippedRelics: this.save.equippedRelics,
      ownedRelics: this.save.relics,
      heroGearMap: this.save.heroGear,
      coop: cfg.coop || null,
    });

    const stage = STAGES[cfg.stageIndex];
    // Show story dialogue in Solo Story Mode (in Co-op, skip blocking pre-cutscene so players stay synced immediately!)
    if (!cfg.coop && cfg.mode === 'story' && stage.preDialogue?.length) {
      this.playDialogue(stage.preDialogue, () => {});
    }
  }

  playDialogue(lines, onDone) {
    if (!lines || !lines.length) {
      onDone?.();
      return;
    }
    this.dialogueQueue = [...lines];
    this.dialogueDoneCb = onDone;
    this.engine.setCutscene(true);
    this.el.dialogueModal.classList.remove('hidden');
    this._advanceDialogue();
  }

  _advanceDialogue() {
    if (!this.dialogueQueue.length) {
      this.el.dialogueModal.classList.add('hidden');
      this.engine.setCutscene(false);
      const cb = this.dialogueDoneCb;
      this.dialogueDoneCb = null;
      cb?.();
      return;
    }
    const cur = this.dialogueQueue.shift();
    this.el.dlgPortrait.src = cur.portrait;
    this.el.dlgSpeaker.textContent = cur.speaker;
    this.el.dlgText.textContent = cur.text;
    this.sound.playGem();
  }

  _syncAutoUpgBtn() {
    if (!this.el.btnAutoUpg) return;
    this.el.btnAutoUpg.textContent = this.save.autoUpgrade ? 'AUTO: ON ⚡' : 'AUTO: OFF';
    this.el.btnAutoUpg.classList.toggle('on', !!this.save.autoUpgrade);
  }

  updateHud({ player, shards, phaseTitle, objective, buffs, party = [] }) {
    const isMaxLv = player.level >= MAX_RUN_LEVEL;
    this.el.hudLevelBadge.textContent = isMaxLv ? `LV. ${player.level} MAX` : `LV. ${player.level}`;
    const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
    this.el.hudHpFill.style.width = `${hpPct}%`;
    this.el.hudHpText.textContent = player.downed
      ? 'BUTUH REVIVE!'
      : `${Math.ceil(player.hp)} / ${player.maxHp}`;

    const xpPct = isMaxLv ? 100 : Math.max(0, Math.min(100, (player.xp / player.xpToNext) * 100));
    this.el.hudXpFill.style.width = `${xpPct}%`;
    this.el.hudXpText.textContent = isMaxLv
      ? `LEVEL MAKS (${MAX_RUN_LEVEL})`
      : `XP ${player.xp} / ${player.xpToNext}`;

    // Overdrive Fever Bar & Combo Streak Badge
    if (player.overdriveTimer > 0) {
      const odPct = Math.max(0, Math.min(100, (player.overdriveTimer / 8.0) * 100));
      this.el.hudFeverFill.style.width = `${odPct}%`;
      this.el.hudFeverText.textContent = `🔥 OVERDRIVE ${player.overdriveTimer.toFixed(1)}d`;
      this.el.hudFeverFill.parentElement.classList.add('fever-active');
    } else {
      const fvPct = Math.max(0, Math.min(100, player.fever || 0));
      this.el.hudFeverFill.style.width = `${fvPct}%`;
      this.el.hudFeverText.textContent = `OVERDRIVE ${Math.round(fvPct)}%`;
      this.el.hudFeverFill.parentElement.classList.remove('fever-active');
    }

    if (player.comboCount >= 3) {
      this.el.hudComboBadge.classList.remove('hidden');
      this.el.hudComboBadge.textContent = `🔥 ${player.comboCount} HIT!`;
    } else {
      this.el.hudComboBadge.classList.add('hidden');
    }

    this.el.hudStageTitle.textContent = phaseTitle;
    this.el.hudObjective.textContent = objective;
    if (this.el.hudCoins) this.el.hudCoins.textContent = `${player.coins ?? 0}`;
    this.el.hudShards.textContent = `${this.save.shards + shards}`;

    this._setCd(this.el.cdDash, player.dashCdTimer);
    this._setCd(this.el.cdSkill, player.skillCdTimer);
    this._setCd(this.el.cdUlti, player.ultiCdTimer);

    const sig = buffs.join('|');
    if (this._lastBuffSig !== sig) {
      this._lastBuffSig = sig;
      this.el.hudBuffStrip.innerHTML = buffs
        .map((b) => `<span class="buff-chip">${b}</span>`)
        .join('');
    }

    // Co-op Party HUD HP Bars (teammates)
    if (this.el.coopPartyHud) {
      const mates = party.filter((m) => !m.isSelf);
      if (mates.length === 0) {
        this.el.coopPartyHud.classList.add('hidden');
      } else {
        this.el.coopPartyHud.classList.remove('hidden');
        this.el.coopPartyHud.innerHTML = mates.map((m) => {
          const pct = Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100));
          return `
            <div class="party-chip ${m.downed ? 'downed' : ''}">
              <div class="party-row">
                <span>${m.icon} ${m.name}</span>
                <span style="color:#fde047;">LV.${m.lv}</span>
              </div>
              <div class="bar-wrap" style="height:8px;">
                <div class="bar-fill" style="width:${pct}%;background:${m.downed ? '#ef4444' : '#38bdf8'};"></div>
                <span class="bar-label" style="font-size:8px;">${m.downed ? 'TUMBANG!' : `${m.hp}/${m.maxHp}`}</span>
              </div>
            </div>`;
        }).join('');
      }
    }
  }

  renderShopPanel(info) {
    const el = this.el?.shopPanel;
    if (!el) return;
    if (!info) {
      this._lastShopInfo = null;
      this._shopMinimized = false;
      el.classList.add('hidden');
      el.classList.remove('minimized');
      el.innerHTML = '';
      return;
    }
    this._lastShopInfo = info;
    el.classList.remove('hidden');
    if (this._shopMinimized) {
      el.classList.add('minimized');
      el.innerHTML = `
        <button type="button" class="shop-reopen-pill" data-shop-toggle="open">
          🛒 BUKA PEDAGANG • 🪙 ${info.coins}
        </button>`;
      return;
    }
    el.classList.remove('minimized');
    el.innerHTML = `
      <div class="shop-header">
        <div class="shop-head-left">
          <span class="shop-title">🛒 PEDAGANG LABIRIN</span>
          <span class="shop-persist-badge">💾 Tersimpan u/ ${info.heroName}</span>
        </div>
        <div class="shop-head-right">
          <span class="shop-coin-pill">🪙 ${info.coins}</span>
          <button type="button" class="shop-close-btn" data-shop-toggle="min" aria-label="Tutup Toko">✕</button>
        </div>
      </div>
      <div class="shop-grid-btns">
        ${info.items.map((it) => {
          const lvBadge = it.persistent ? `Lv.${it.bought}/${it.max}` : `HP ${info.hp}/${info.maxHp}`;
          const priceTxt = it.maxed ? 'MAX' : it.hpFull ? 'HP PENUH' : `🪙 ${it.price}`;
          const stateCls = it.maxed || it.hpFull ? 'maxed' : it.affordable ? 'ready' : 'poor';
          return `
            <button type="button" class="shop-btn ${stateCls}" data-shop="${it.id}">
              <div class="shop-btn-top">
                <span class="shop-item-name">${it.icon} ${it.label}</span>
                <span class="shop-item-lv">${lvBadge}</span>
              </div>
              <div class="shop-btn-bot">
                <span class="shop-item-sub">${it.sub}</span>
                <span class="shop-item-price">${priceTxt}</span>
              </div>
            </button>`;
        }).join('')}
      </div>`;
  }

  _setCd(el, val) {
    if (val > 0.08) {
      el.classList.remove('hidden');
      el.textContent = val >= 1 ? Math.ceil(val) : val.toFixed(1);
    } else {
      el.classList.add('hidden');
    }
  }

  updateBossHud(boss) {
    if (!boss) {
      this.el.bossHud.classList.add('hidden');
      return;
    }
    this.el.bossHud.classList.remove('hidden');
    this.el.bossPortrait.src = boss.portrait;
    this.el.bossName.textContent = boss.name;
    const pct = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
    this.el.bossHpFill.style.width = `${pct}%`;
    this.el.bossHpText.textContent = `${Math.ceil(boss.hp)} / ${boss.maxHp}`;
  }

  showLevelUpPrompt(level, choices, stacks = {}) {
    // Always Non-Blocking Quick-Upgrade Strip! Never freezes combat or hides the battlefield!
    const usedSlots = Object.keys(stacks).filter((k) => stacks[k] > 0).length;
    if (this.el.quickUpgLabel) {
      this.el.quickUpgLabel.textContent = `⚡ LV.${level}/${MAX_RUN_LEVEL} • Slot Skill ${usedSlots}/${MAX_SKILL_SLOTS} (Maks Lv.${MAX_SKILL_STACK}):`;
    }
    this.el.coopUpgradeBtns.innerHTML = '';
    choices.forEach((upg, idx) => {
      const nextLv = (stacks[upg.id] || 0) + 1;
      const evoTag = nextLv === MAX_SKILL_STACK ? ' 🌟EVO!' : ` (Lv.${nextLv}/${MAX_SKILL_STACK})`;
      const b = document.createElement('button');
      b.className = 'coop-upg-btn';
      b.innerHTML = `<span style="color:#fde047">[${idx + 1}]</span> ${upg.icon} ${upg.shortLabel || upg.title}${evoTag}`;
      b.title = upg.desc;
      b.addEventListener('click', () => {
        this.el.coopUpgradeBar.classList.add('hidden');
        this.engine.applyUpgrade(upg);
      });
      this.el.coopUpgradeBtns.appendChild(b);
    });
    this.el.coopUpgradeBar.classList.remove('hidden');
  }

  openPauseModal() {
    this.engine.setPaused(true);
    const p = this.engine.player;
    this.el.resultBadge.textContent = 'GAME DIJEDA';
    this.el.resultTitle.textContent = 'PAUSE';
    this.el.resultDesc.textContent = 'Istirahat sejenak sebelum kembali menebas zombie dungeon.';
    this.el.resultStats.innerHTML = `
      <div>Karakter: <strong>${p.cfg.name} (LV.${p.level})</strong></div>
      <div>Zombie Terbasmi: <strong>${this.engine.kills}</strong></div>
      <div>ATK Mult: <strong>${Math.round(p.atkMult * 100)}%</strong></div>
      <div>Soul Shards: <strong>+${p.shards}</strong></div>
    `;
    this.el.btnResume.classList.remove('hidden');
    this.el.btnNextStage.classList.add('hidden');
    this.el.resultModal.classList.remove('hidden');
  }

  handleStageEnd(res) {
    this.el.coopUpgradeBar.classList.add('hidden');
    this.renderShopPanel(null);
    const stageObj = STAGES[res.stageIndex ?? res.stage?.index ?? 0] || STAGES[0];
    const myId = this.coop.active ? this.coop.selfId : 'local';
    const myShards = res.shardsBy ? (res.shardsBy[myId] ?? res.shards) : res.shards;
    const myLevel = res.levelBy ? (res.levelBy[myId] ?? res.level) : res.level;
    const myRelicId = res.relicBy ? (res.relicBy[myId] || null) : res.droppedRelicId;
    const myGear = res.gearBy ? res.gearBy[myId] : null;
    if (myGear && myGear.heroId) {
      this._persistHeroGear(myGear.heroId, myGear);
    }

    this.save.shards += myShards;
    let newRelic = null;
    if (myRelicId && !this.save.relics.includes(myRelicId)) {
      this.save.relics.push(myRelicId);
      newRelic = RELICS.find((r) => r.id === myRelicId) || null;
      if (newRelic && this.save.equippedRelics.length < 2) this.save.equippedRelics.push(newRelic.id);
    }
    if (res.mode === 'free') {
      this.save.bestWave = Math.max(this.save.bestWave, res.wave);
      this.save.bestKills = Math.max(this.save.bestKills, res.kills);
    }

    if (res.victory && res.mode === 'story') {
      if (stageObj.index + 1 > this.save.unlockedStage && stageObj.index + 1 < STAGES.length) {
        this.save.unlockedStage = stageObj.index + 1;
      }
      if (stageObj.unlockHero && !this.save.storyHeroes.includes(stageObj.unlockHero)) {
        this.save.storyHeroes.push(stageObj.unlockHero);
      }
    }
    writeSave(this.save);
    this.coop.setLoadout(this.save.equippedRelics, this.save.relics, this.save.heroGear);

    const showSummary = () => {
      this.el.btnResume.classList.add('hidden');
      const canHostAdvance = !this.coop.active || this.coop.isHost;
      if (res.victory) {
        this.sound.playLevelUp();
        this.el.resultBadge.textContent = `${stageObj.num} SELESAI!`;
        this.el.resultTitle.textContent = 'KEMENANGAN GERHANA';
        this.el.resultDesc.textContent = stageObj.index < STAGES.length - 1
          ? `Lantai berhasil diamankan! Lanjut menuju ${STAGES[stageObj.index + 1].num}: ${STAGES[stageObj.index + 1].name}.`
          : 'Selamat! Kamu telah menamatkan seluruh 5 Season (50 Chapter) Zero Leveling!';
        if (res.mode === 'story' && stageObj.index < STAGES.length - 1 && canHostAdvance) {
          this.el.btnNextStage.classList.remove('hidden');
        } else {
          this.el.btnNextStage.classList.add('hidden');
        }
      } else {
        this.el.resultBadge.textContent = res.mode === 'free' ? 'SURVIVAL BERAKHIR' : 'TIM TUMBANG';
        this.el.resultTitle.textContent = res.mode === 'free' ? `BERTAHAN HINGGA WAVE ${res.wave}` : 'GAME OVER';
        this.el.resultDesc.textContent = 'Gunakan Soul Shards (◆) di Bengkel Jiwa untuk memperkuat stat permanenmu!';
        this.el.btnNextStage.classList.add('hidden');
      }

      this.el.btnRetry.classList.toggle('hidden', !canHostAdvance);

      this.el.resultStats.innerHTML = `
        <div>Level Akhir: <strong>LV. ${myLevel}</strong></div>
        <div>Zombie Terbasmi: <strong>${res.kills}</strong></div>
        <div>Soul Shards: <strong style="color:#38bdf8">+◆ ${myShards}</strong></div>
        <div>Total Shards: <strong>◆ ${this.save.shards}</strong></div>
        ${newRelic ? `<div style="grid-column:1/-1;color:#fde047;text-align:center;">🏺 PUSAKA BARU: <strong>${newRelic.icon} ${newRelic.name}</strong><br/><small>${newRelic.desc}</small></div>` : (res.relicBy && Object.keys(res.relicBy).length > 0 ? `<div style="grid-column:1/-1;color:#94a3b8;text-align:center;">🏺 Kamu tidak kebagian drop Pusaka kali ini.</div>` : '')}
        ${res.victory && stageObj.unlockHero && HEROES[stageObj.unlockHero] ? `<div style="grid-column:1/-1;color:#4ade80;text-align:center;">🎉 HERO BARU TERBUKA: <strong>${HEROES[stageObj.unlockHero].name}</strong></div>` : ''}
      `;
      this.el.resultModal.classList.remove('hidden');
    };

    if (!this.coop.active && res.victory && res.mode === 'story' && stageObj.postDialogue?.length) {
      this.playDialogue(stageObj.postDialogue, showSummary);
    } else {
      showSummary();
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__RPG_APP__ = new AppController();
});
