// Multi-Touch Virtual Joystick + Action Cluster + Keyboard/Mouse Input Manager
export class InputController {
  constructor(canvas, sound) {
    this.canvas = canvas;
    this.sound = sound;

    this.keys = new Set();
    this.joyVec = { x: 0, y: 0 };
    this.joyTouchId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.joyMaxRadius = 46;

    this.attackHeld = false;
    this.mouseAttackHeld = false;
    this.activeBtnTouches = new Map(); // touchId -> action

    this.queued = {
      dash: false,
      skill: false,
      ulti: false,
    };

    this.aimWorld = null; // optional mouse pointer world hint
    this.mouseScreen = { x: 0, y: 0, active: false };

    this._bindKeyboard();
    this._bindTouch();
    this._bindMouse();
  }

  reset() {
    this.keys.clear();
    this.joyVec.x = 0;
    this.joyVec.y = 0;
    this.joyTouchId = null;
    this.attackHeld = false;
    this.mouseAttackHeld = false;
    this.activeBtnTouches.clear();
    this.queued.dash = false;
    this.queued.skill = false;
    this.queued.ulti = false;
    this._updateJoystickVisual(0, 0);
    document.querySelectorAll('.act-btn.pressed').forEach((el) => el.classList.remove('pressed'));
  }

  getMoveVector() {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      return { x: kx / len, y: ky / len };
    }
    return { x: this.joyVec.x, y: this.joyVec.y };
  }

  isAttacking() {
    return (
      this.attackHeld ||
      this.mouseAttackHeld ||
      this.keys.has('Space') ||
      this.keys.has('KeyJ')
    );
  }

  consumeAction(name) {
    const v = this.queued[name];
    this.queued[name] = false;
    return v;
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      this.sound.unlock();
      this.keys.add(e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK') {
        this.queued.dash = true;
      } else if (e.code === 'KeyE' || e.code === 'KeyL') {
        this.queued.skill = true;
      } else if (e.code === 'KeyQ' || e.code === 'KeyU') {
        this.queued.ulti = true;
      }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        if (document.activeElement?.tagName !== 'SELECT') {
          e.preventDefault();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.reset();
    });
  }

  _bindMouse() {
    this.canvas.addEventListener('mousedown', (e) => {
      this.sound.unlock();
      if (e.button === 0) {
        this.mouseAttackHeld = true;
        this.mouseScreen = { x: e.clientX, y: e.clientY, active: true };
      } else if (e.button === 2) {
        this.queued.dash = true;
      }
    });
    window.addEventListener('mousemove', (e) => {
      this.mouseScreen.x = e.clientX;
      this.mouseScreen.y = e.clientY;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseAttackHeld = false;
      }
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _bindTouch() {
    const joyZone = document.getElementById('joystickZone');
    const joyBase = document.getElementById('joystickBase');

    const updateJoy = (clientX, clientY) => {
      const dx = clientX - this.joyOrigin.x;
      const dy = clientY - this.joyOrigin.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) {
        this.joyVec.x = 0;
        this.joyVec.y = 0;
        this._updateJoystickVisual(0, 0);
        return;
      }
      const clamped = Math.min(dist, this.joyMaxRadius);
      const nx = dx / dist;
      const ny = dy / dist;
      const mag = clamped / this.joyMaxRadius;
      this.joyVec.x = nx * mag;
      this.joyVec.y = ny * mag;
      this._updateJoystickVisual(nx * clamped, ny * clamped);
    };

    if (joyZone && joyBase) {
      joyZone.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.sound.unlock();
        if (this.joyTouchId !== null) return;
        const t = e.changedTouches[0];
        this.joyTouchId = t.identifier;
        // Snap joystick origin smoothly to where the player's thumb lands (no initial jerk!)
        const zoneRect = joyZone.getBoundingClientRect();
        this.joyOrigin.x = t.clientX;
        this.joyOrigin.y = t.clientY;
        const offX = t.clientX - (zoneRect.left + zoneRect.width / 2);
        const offY = t.clientY - (zoneRect.top + zoneRect.height / 2);
        joyBase.style.transform = `translate(${Math.max(-45, Math.min(45, offX)).toFixed(0)}px, ${Math.max(-35, Math.min(35, offY)).toFixed(0)}px)`;
        updateJoy(t.clientX, t.clientY);
      }, { passive: false });

      joyZone.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.joyTouchId) {
            updateJoy(t.clientX, t.clientY);
            break;
          }
        }
      }, { passive: false });

      const endJoy = (e) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.joyTouchId) {
            this.joyTouchId = null;
            this.joyVec.x = 0;
            this.joyVec.y = 0;
            joyBase.style.transform = 'translate(0px, 0px)';
            this._updateJoystickVisual(0, 0);
            break;
          }
        }
      };
      joyZone.addEventListener('touchend', endJoy);
      joyZone.addEventListener('touchcancel', endJoy);
    }

    // Action buttons (support both multi-touch AND desktop click!)
    const buttons = document.querySelectorAll('.act-btn');
    buttons.forEach((btn) => {
      const action = btn.dataset.action;

      const triggerStart = () => {
        this.sound.unlock();
        btn.classList.add('pressed');
        if (action === 'attack') {
          this.attackHeld = true;
        } else if (action === 'dash') {
          this.queued.dash = true;
        } else if (action === 'skill') {
          this.queued.skill = true;
        } else if (action === 'ulti') {
          this.queued.ulti = true;
        }
      };

      const triggerEnd = () => {
        btn.classList.remove('pressed');
        if (action === 'attack') {
          // Only release if no remaining touch holds attack
          let stillHoldingAttack = false;
          for (const act of this.activeBtnTouches.values()) {
            if (act === 'attack') stillHoldingAttack = true;
          }
          if (!stillHoldingAttack) this.attackHeld = false;
        }
      };

      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        for (let i = 0; i < e.changedTouches.length; i++) {
          this.activeBtnTouches.set(e.changedTouches[i].identifier, action);
        }
        triggerStart();
      }, { passive: false });

      const onTouchFinish = (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          this.activeBtnTouches.delete(e.changedTouches[i].identifier);
        }
        triggerEnd();
      };
      btn.addEventListener('touchend', onTouchFinish, { passive: false });
      btn.addEventListener('touchcancel', onTouchFinish, { passive: false });

      btn.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        triggerStart();
      });
      btn.addEventListener('mouseup', (e) => {
        e.stopPropagation();
        triggerEnd();
      });
      btn.addEventListener('mouseleave', () => {
        if (action === 'attack' && this.activeBtnTouches.size === 0) {
          this.attackHeld = false;
        }
        btn.classList.remove('pressed');
      });
    });
  }

  _updateJoystickVisual(dx, dy) {
    const knob = document.getElementById('joystickKnob');
    if (knob) {
      knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    }
  }
}
