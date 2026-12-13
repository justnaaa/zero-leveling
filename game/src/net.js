// Modular Co-op Multiplayer Transport Layer
// - Default (Option A): Zero-cost Serverless WebRTC P2P (PeerJS public broker + BroadcastChannel same-device bridge)
// - Ready for Upgrade (Option B): Supabase Realtime Broadcast / PartyKit WebSocket adapter with identical interface

export const NET_CONFIG = {
  // Switch to 'supabase' when migrating to Option B (see MULTIPLAYER_DEV_NOTES.md)
  provider: 'p2p',
  supabaseUrl: '',
  supabaseAnonKey: '',
  maxPlayers: 4,
};

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(len = 5) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CHARS[Math.floor(Math.random() * CHARS.length)];
  }
  return out;
}

export function randomPlayerId() {
  return 'p_' + Math.random().toString(36).slice(2, 10);
}

let peerJsLoadPromise = null;
function loadPeerJsScript() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.Peer) return Promise.resolve(window.Peer);
  if (peerJsLoadPromise) return peerJsLoadPromise;

  const urls = [
    'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
    'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
  ];

  peerJsLoadPromise = new Promise((resolve) => {
    let idx = 0;
    const tryNext = () => {
      if (window.Peer) return resolve(window.Peer);
      if (idx >= urls.length) return resolve(null);
      const s = document.createElement('script');
      s.src = urls[idx++];
      s.async = true;
      const timer = setTimeout(() => {
        s.remove();
        tryNext();
      }, 4500);
      s.onload = () => {
        clearTimeout(timer);
        resolve(window.Peer || null);
      };
      s.onerror = () => {
        clearTimeout(timer);
        s.remove();
        tryNext();
      };
      document.head.appendChild(s);
    };
    tryNext();
  });
  return peerJsLoadPromise;
}

// ==================== OPTION A: WEBRTC P2P + BROADCASTCHANNEL ====================
class PeerP2PTransport {
  constructor(handlers) {
    this.h = handlers; // { onPacket(pkt), onStatus(statusText, connected) }
    this.peer = null;
    this.bc = null;
    this.isHost = false;
    this.roomCode = '';
    this.selfId = '';
    this.clientConns = new Map(); // playerId -> PeerJS DataConnection
    this.hostConn = null;
    this.seq = 1;
    this.seenSeq = new Map(); // fromId -> highest seq
  }

  _wrap(type, payload, to = null) {
    return {
      from: this.selfId,
      to,
      seq: this.seq++,
      type,
      payload,
    };
  }

  _shouldAccept(pkt) {
    if (!pkt || !pkt.from || pkt.from === this.selfId) return false;
    if (pkt.to && pkt.to !== this.selfId) return false;
    const key = `${pkt.from}:${pkt.seq}`;
    if (this.seenSeq.has(key)) return false;
    this.seenSeq.set(key, true);
    if (this.seenSeq.size > 600) {
      const firstKey = this.seenSeq.keys().next().value;
      this.seenSeq.delete(firstKey);
    }
    return true;
  }

  async hostRoom(roomCode, selfId) {
    this.disconnect();
    this.isHost = true;
    this.roomCode = roomCode.toUpperCase();
    this.selfId = selfId;

    // 1. Local BroadcastChannel (instant multi-tab / offline testing & LAN same-browser play)
    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(`pnol_room_${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        if (this._shouldAccept(ev.data)) {
          this.h.onPacket(ev.data);
        }
      };
    }

    // 2. Online Cross-Device WebRTC via PeerJS public signaling
    this.h.onStatus('Menyiapkan sinyal P2P Room...', true);
    const PeerClass = await loadPeerJsScript();
    if (!PeerClass) {
      this.h.onStatus('Room Lokal Aktif (Mode Offline/Tab). Online P2P aktif saat terhubung internet.', true);
      return;
    }

    try {
      const hostBrokerId = `pnol-rpg-v1-host-${this.roomCode}`;
      this.peer = new PeerClass(hostBrokerId, { debug: 0 });
      this.peer.on('open', () => {
        this.h.onStatus(`Room Online P2P Aktif • Kode: ${this.roomCode}`, true);
      });
      this.peer.on('connection', (conn) => {
        conn.on('data', (pkt) => {
          if (pkt?.from) this.clientConns.set(pkt.from, conn);
          if (this._shouldAccept(pkt)) {
            this.h.onPacket(pkt);
          }
        });
        conn.on('close', () => {
          for (const [pid, c] of this.clientConns.entries()) {
            if (c === conn) {
              this.clientConns.delete(pid);
              this.h.onPacket({ from: pid, seq: Date.now(), type: 'peer_leave', payload: {} });
            }
          }
        });
      });
      this.peer.on('error', (err) => {
        const msg = err?.type === 'unavailable-id'
          ? 'Kode room sedang dipakai, silakan buat kode baru.'
          : 'Room aktif di jaringan lokal (sinyal P2P publik tertunda).';
        this.h.onStatus(msg, err?.type !== 'unavailable-id');
      });
    } catch (_) {
      this.h.onStatus('Room Lokal Aktif.', true);
    }
  }

  async joinRoom(roomCode, selfId, onConnected) {
    this.disconnect();
    this.isHost = false;
    this.roomCode = roomCode.toUpperCase();
    this.selfId = selfId;
    let joined = false;

    const markJoined = (via) => {
      if (joined) return;
      joined = true;
      this.h.onStatus(`Terhubung ke Room ${this.roomCode} (${via})`, true);
      onConnected?.();
    };

    // 1. Local BroadcastChannel probe
    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(`pnol_room_${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        if (this._shouldAccept(ev.data)) {
          if (ev.data.type === 'roster_sync' || ev.data.type === 'welcome') {
            markJoined('Lokal');
          }
          this.h.onPacket(ev.data);
        }
      };
      // Immediately send hello over BroadcastChannel
      setTimeout(() => {
        if (this.bc) onConnected?.();
      }, 60);
    }

    // 2. Online Cross-Device WebRTC via PeerJS
    this.h.onStatus(`Menghubungkan ke Room ${this.roomCode}...`, false);
    const PeerClass = await loadPeerJsScript();
    if (!PeerClass) return;

    try {
      this.peer = new PeerClass(undefined, { debug: 0 });
      this.peer.on('open', () => {
        const hostBrokerId = `pnol-rpg-v1-host-${this.roomCode}`;
        const conn = this.peer.connect(hostBrokerId, { reliable: false });
        this.hostConn = conn;
        conn.on('open', () => {
          markJoined('WebRTC P2P');
        });
        conn.on('data', (pkt) => {
          if (this._shouldAccept(pkt)) {
            markJoined('WebRTC P2P');
            this.h.onPacket(pkt);
          }
        });
        conn.on('close', () => {
          this.h.onStatus('Koneksi dengan Host terputus.', false);
          this.h.onPacket({ from: 'host', seq: Date.now(), type: 'host_closed', payload: {} });
        });
      });
      this.peer.on('error', () => {
        if (!joined) {
          this.h.onStatus('Mencari Room... pastikan kode benar & Host sedang membuka lobby.', false);
        }
      });
    } catch (_) {}
  }

  broadcastFromHost(type, payload, targetId = null) {
    const pkt = this._wrap(type, payload, targetId);
    if (this.bc) {
      try { this.bc.postMessage(pkt); } catch (_) {}
    }
    for (const [pid, conn] of this.clientConns.entries()) {
      if (targetId && pid !== targetId) continue;
      if (conn && conn.open) {
        try { conn.send(pkt); } catch (_) {}
      }
    }
  }

  sendToHost(type, payload) {
    const pkt = this._wrap(type, payload, null);
    if (this.bc) {
      try { this.bc.postMessage(pkt); } catch (_) {}
    }
    if (this.hostConn && this.hostConn.open) {
      try { this.hostConn.send(pkt); } catch (_) {}
    }
  }

  disconnect() {
    if (this.bc) {
      try { this.bc.close(); } catch (_) {}
      this.bc = null;
    }
    for (const conn of this.clientConns.values()) {
      try { conn.close(); } catch (_) {}
    }
    this.clientConns.clear();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch (_) {}
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }
    this.seenSeq.clear();
  }
}

// ==================== OPTION B STUB: SUPABASE REALTIME BROADCAST ====================
// Ready to activate when scaling beyond P2P (Public Room List & Global Leaderboard).
// See MULTIPLAYER_DEV_NOTES.md for 5-minute setup instructions.
class SupabaseRealtimeTransport {
  constructor(handlers) {
    this.h = handlers;
    this.channel = null;
    this.selfId = '';
    this.seq = 1;
  }

  async _initChannel(roomCode, selfId) {
    this.selfId = selfId;
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    const supabase = createClient(NET_CONFIG.supabaseUrl, NET_CONFIG.supabaseAnonKey);
    this.channel = supabase.channel(`pnol_room_${roomCode.toUpperCase()}`, {
      config: { broadcast: { self: false, ack: false } },
    });
    this.channel.on('broadcast', { event: 'pkt' }, ({ payload }) => {
      if (payload && payload.from !== this.selfId && (!payload.to || payload.to === this.selfId)) {
        this.h.onPacket(payload);
      }
    });
    await new Promise((resolve) => {
      this.channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve();
      });
    });
  }

  async hostRoom(roomCode, selfId) {
    await this._initChannel(roomCode, selfId);
    this.h.onStatus(`Supabase Room Aktif • Kode: ${roomCode}`, true);
  }

  async joinRoom(roomCode, selfId, onConnected) {
    await this._initChannel(roomCode, selfId);
    this.h.onStatus(`Terhubung ke Supabase Room ${roomCode}`, true);
    onConnected?.();
  }

  broadcastFromHost(type, payload, targetId = null) {
    this.channel?.send({
      type: 'broadcast',
      event: 'pkt',
      payload: { from: this.selfId, to: targetId, seq: this.seq++, type, payload },
    });
  }

  sendToHost(type, payload) {
    this.channel?.send({
      type: 'broadcast',
      event: 'pkt',
      payload: { from: this.selfId, to: null, seq: this.seq++, type, payload },
    });
  }

  disconnect() {
    this.channel?.unsubscribe();
    this.channel = null;
  }
}

// ==================== HIGH-LEVEL CO-OP SESSION MANAGER ====================
export class CoopSession {
  constructor(callbacks) {
    this.cb = callbacks; // { onRosterChange, onStatusChange, onMatchStart, onWorldSnapshot, onClientInput, onClientUpgrade, onSessionClosed }
    this.selfId = randomPlayerId();
    this.selfName = 'Pemburu';
    this.selfHero = 'raka';
    this.selfLoadout = { relics: [], owned: [], gearByHero: {} };
    this.selfReady = false;
    this.selectedMode = 'story:0';
    this.isHost = false;
    this.active = false;
    this.roomCode = '';
    this.roster = []; // [{ id, name, heroId, isHost, ready, relics, owned, lastSeen }]
    this.heartbeatTimer = null;

    const Adapter = NET_CONFIG.provider === 'supabase' ? SupabaseRealtimeTransport : PeerP2PTransport;
    this.transport = new Adapter({
      onPacket: (pkt) => this._handlePacket(pkt),
      onStatus: (txt, ok) => this.cb.onStatusChange?.(txt, ok),
    });
  }

  _currentHeroGear() {
    const g = this.selfLoadout.gearByHero?.[this.selfHero];
    if (!g || typeof g !== 'object') return { coins: 0, maxhp: 0, atk: 0, spd: 0 };
    return {
      coins: Math.max(0, Math.floor(Number(g.coins) || 0)),
      maxhp: Math.max(0, Math.min(10, Math.floor(Number(g.maxhp) || 0))),
      atk: Math.max(0, Math.min(10, Math.floor(Number(g.atk) || 0))),
      spd: Math.max(0, Math.min(8, Math.floor(Number(g.spd) || 0))),
    };
  }

  async createRoom(name, heroId) {
    this.leaveRoom();
    this.selfName = (name || 'Host').trim().slice(0, 14) || 'Host';
    this.selfHero = heroId || 'raka';
    this.isHost = true;
    this.selfReady = true;
    this.active = true;
    this.roomCode = generateRoomCode(5);
    this.roster = [{
      id: this.selfId,
      name: this.selfName,
      heroId: this.selfHero,
      isHost: true,
      ready: true,
      relics: this.selfLoadout.relics,
      owned: this.selfLoadout.owned,
      gear: this._currentHeroGear(),
      lastSeen: Date.now(),
    }];
    this.cb.onRosterChange?.(this.roster, this.roomCode, true, this.selectedMode);
    await this.transport.hostRoom(this.roomCode, this.selfId);
    this._startHeartbeat();
    return this.roomCode;
  }

  async joinRoom(code, name, heroId) {
    this.leaveRoom();
    const cleanCode = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length < 3) {
      this.cb.onStatusChange?.('Masukkan kode room minimal 3 karakter.', false);
      return;
    }
    this.selfName = (name || 'Rekan').trim().slice(0, 14) || 'Rekan';
    this.selfHero = heroId || 'mina';
    this.isHost = false;
    this.selfReady = false;
    this.active = true;
    this.roomCode = cleanCode;
    this.roster = [{
      id: this.selfId,
      name: this.selfName,
      heroId: this.selfHero,
      isHost: false,
      ready: false,
      lastSeen: Date.now(),
    }];
    this.cb.onRosterChange?.(this.roster, this.roomCode, false, this.selectedMode);

    await this.transport.joinRoom(cleanCode, this.selfId, () => {
      this.transport.sendToHost('join_req', {
        name: this.selfName,
        heroId: this.selfHero,
        relics: this.selfLoadout.relics,
        owned: this.selfLoadout.owned,
        gear: this._currentHeroGear(),
      });
    });
    this._startHeartbeat();
  }

  setLoadout(relics = [], owned = [], gearByHero = null) {
    this.selfLoadout = {
      relics: relics.slice(0, 2),
      owned: owned.slice(0, 12),
      gearByHero: gearByHero || this.selfLoadout.gearByHero || {},
    };
    const gear = this._currentHeroGear();
    if (this.active && this.isHost) {
      const me = this.roster.find((r) => r.id === this.selfId);
      if (me) {
        me.relics = this.selfLoadout.relics;
        me.owned = this.selfLoadout.owned;
        me.gear = gear;
      }
    } else if (this.active && !this.isHost) {
      this.transport.sendToHost('ping', {
        name: this.selfName,
        heroId: this.selfHero,
        ready: this.selfReady,
        relics: this.selfLoadout.relics,
        owned: this.selfLoadout.owned,
        gear,
      });
    }
  }

  toggleSelfReady() {
    if (!this.active || this.isHost) return true;
    this.selfReady = !this.selfReady;
    this.transport.sendToHost('ready_change', { ready: this.selfReady });
    return this.selfReady;
  }

  setHostMode(modeStr) {
    this.selectedMode = modeStr || 'story:0';
    if (this.active && this.isHost) {
      this._broadcastRoster();
    }
  }

  sendCoopSignal(sig) {
    if (!this.active) return;
    if (this.isHost) {
      this.cb.onCoopSignal?.(this.selfId, sig);
    } else {
      this.transport.sendToHost('coop_signal', sig);
    }
  }

  updateSelfHero(heroId) {
    this.selfHero = heroId;
    const gear = this._currentHeroGear();
    if (!this.active) return;
    if (this.isHost) {
      const me = this.roster.find((r) => r.id === this.selfId);
      if (me) {
        me.heroId = heroId;
        me.gear = gear;
      }
      this._broadcastRoster();
    } else {
      this.transport.sendToHost('hero_change', { heroId, gear });
    }
  }

  hostStartMatch(runConfig) {
    if (!this.active || !this.isHost) return;
    const me = this.roster.find((r) => r.id === this.selfId);
    if (me) me.gear = this._currentHeroGear();
    const payload = {
      ...runConfig,
      roster: this.roster.map((r) => ({
        id: r.id,
        name: r.name,
        heroId: r.heroId,
        isHost: r.isHost,
        relics: r.relics || [],
        owned: r.owned || [],
        gear: r.gear || { coins: 0, maxhp: 0, atk: 0, spd: 0 },
      })),
    };
    this.transport.broadcastFromHost('match_start', payload);
    this.cb.onMatchStart?.(payload);
  }

  sendInputToHost(inputState) {
    if (!this.active || this.isHost) return;
    this.transport.sendToHost('client_input', inputState);
  }

  sendUpgradeChoiceToHost(upgradeId) {
    if (!this.active || this.isHost) return;
    this.transport.sendToHost('client_upgrade', { upgradeId });
  }

  sendShopBuyToHost(itemId) {
    if (!this.active || this.isHost) return;
    this.transport.sendToHost('client_shop_buy', { itemId });
  }

  broadcastSnapshot(snapshot) {
    if (!this.active || !this.isHost) return;
    this.transport.broadcastFromHost('world_snap', snapshot);
  }

  broadcastMatchEnd(resultPayload) {
    if (!this.active || !this.isHost) return;
    this.transport.broadcastFromHost('match_end', resultPayload);
  }

  leaveRoom() {
    if (this.active) {
      if (this.isHost) {
        this.transport.broadcastFromHost('host_closed', {});
      } else {
        this.transport.sendToHost('peer_leave', {});
      }
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.transport.disconnect();
    this.active = false;
    this.isHost = false;
    this.roomCode = '';
    this.roster = [];
  }

  _startHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (!this.active) return;
      const now = Date.now();
      if (this.isHost) {
        // Prune silent disconnected clients (> 7s without ping)
        const before = this.roster.length;
        this.roster = this.roster.filter((r) => r.isHost || now - r.lastSeen < 7500);
        if (this.roster.length !== before) {
          this._broadcastRoster();
        } else {
          this.transport.broadcastFromHost('roster_sync', { roster: this.roster, mode: this.selectedMode });
        }
      } else {
        this.transport.sendToHost('ping', {
          name: this.selfName,
          heroId: this.selfHero,
          ready: this.selfReady,
          relics: this.selfLoadout.relics,
          owned: this.selfLoadout.owned,
          gear: this._currentHeroGear(),
        });
      }
    }, 1400);
  }

  _broadcastRoster() {
    this.transport.broadcastFromHost('roster_sync', { roster: this.roster, mode: this.selectedMode });
    this.cb.onRosterChange?.(this.roster, this.roomCode, true, this.selectedMode);
  }

  _handlePacket(pkt) {
    if (!this.active) return;
    const { from, type, payload } = pkt;

    if (this.isHost) {
      if (type === 'join_req' || type === 'ping') {
        let existing = this.roster.find((r) => r.id === from);
        if (!existing) {
          if (this.roster.length >= NET_CONFIG.maxPlayers) {
            this.transport.broadcastFromHost('room_full', {}, from);
            return;
          }
          existing = {
            id: from,
            name: (payload?.name || 'Rekan').slice(0, 14),
            heroId: payload?.heroId || 'mina',
            isHost: false,
            ready: !!payload?.ready,
            relics: Array.isArray(payload?.relics) ? payload.relics.slice(0, 2) : [],
            owned: Array.isArray(payload?.owned) ? payload.owned.slice(0, 12) : [],
            gear: payload?.gear || { coins: 0, maxhp: 0, atk: 0, spd: 0 },
            lastSeen: Date.now(),
          };
          this.roster.push(existing);
          this._broadcastRoster();
        } else {
          existing.lastSeen = Date.now();
          if (Array.isArray(payload?.relics)) existing.relics = payload.relics.slice(0, 2);
          if (Array.isArray(payload?.owned)) existing.owned = payload.owned.slice(0, 12);
          if (payload?.gear) existing.gear = payload.gear;
          if (type === 'join_req') {
            existing.name = (payload?.name || existing.name).slice(0, 14);
            existing.heroId = payload?.heroId || existing.heroId;
            this._broadcastRoster();
          }
        }
      } else if (type === 'hero_change') {
        const p = this.roster.find((r) => r.id === from);
        if (p && payload?.heroId) {
          p.heroId = payload.heroId;
          if (payload.gear) p.gear = payload.gear;
          p.lastSeen = Date.now();
          this._broadcastRoster();
        }
      } else if (type === 'ready_change') {
        const p = this.roster.find((r) => r.id === from);
        if (p) {
          p.ready = !!payload?.ready;
          p.lastSeen = Date.now();
          this._broadcastRoster();
        }
      } else if (type === 'coop_signal') {
        this.cb.onCoopSignal?.(from, payload);
      } else if (type === 'peer_leave') {
        this.roster = this.roster.filter((r) => r.id !== from);
        this._broadcastRoster();
      } else if (type === 'client_input') {
        const p = this.roster.find((r) => r.id === from);
        if (p) p.lastSeen = Date.now();
        this.cb.onClientInput?.(from, payload);
      } else if (type === 'client_upgrade') {
        this.cb.onClientUpgrade?.(from, payload?.upgradeId);
      } else if (type === 'client_shop_buy') {
        this.cb.onClientShopBuy?.(from, payload?.itemId);
      }
    } else {
      // Client handlers
      if (type === 'roster_sync' && Array.isArray(payload?.roster)) {
        this.roster = payload.roster;
        if (payload.mode) this.selectedMode = payload.mode;
        this.cb.onRosterChange?.(this.roster, this.roomCode, false, this.selectedMode);
      } else if (type === 'room_full') {
        this.cb.onStatusChange?.('Room sudah penuh (maksimal 4 pemain).', false);
        this.leaveRoom();
      } else if (type === 'match_start') {
        this.cb.onMatchStart?.(payload);
      } else if (type === 'world_snap') {
        this.cb.onWorldSnapshot?.(payload);
      } else if (type === 'match_end') {
        this.cb.onMatchEnd?.(payload);
      } else if (type === 'host_closed') {
        this.cb.onStatusChange?.('Host menutup Room.', false);
        this.leaveRoom();
        this.cb.onSessionClosed?.();
      }
    }
  }
}
