// G0739: Harpoon Bolometer — Custom HTML5 Canvas Game Engine
// Pure Vanilla JS, zero external libraries.

(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const W = canvas.width;
  const H = canvas.height;
  const HUD_HEIGHT = 52;

  // UI Elements
  const hudEl = document.getElementById("hud");
  const hudSector = document.getElementById("hud-sector");
  const hudRelays = document.getElementById("hud-relays");
  const hudBoloPct = document.getElementById("hud-bolo-pct");
  const hudBoloBar = document.getElementById("hud-bolo-bar");
  const hudHeatmap = document.getElementById("hud-heatmap");
  const hudWinch = document.getElementById("hud-winch");
  const hudWind = document.getElementById("hud-wind");
  const hudTimer = document.getElementById("hud-timer");
  const hudAmmo = document.getElementById("hud-ammo");
  const hudOxygenBar = document.getElementById("hud-oxygen-bar");
  const btnPauseHud = document.getElementById("btn-pause-hud");
  const btnMute = document.getElementById("btn-mute");
  const btnRestartHud = document.getElementById("btn-restart-hud");

  const screenLoading = document.getElementById("screen-loading");
  const loaderBar = document.getElementById("loader-bar");
  const loaderStatus = document.getElementById("loader-status");
  const screenTitle = document.getElementById("screen-title");
  const screenLevels = document.getElementById("screen-levels");
  const screenInstructions = document.getElementById("screen-instructions");
  const screenSettings = document.getElementById("screen-settings");
  const screenPause = document.getElementById("screen-pause");
  const screenLevelClear = document.getElementById("screen-level-clear");
  const screenWin = document.getElementById("screen-win");
  const screenLose = document.getElementById("screen-lose");
  const levelClearStats = document.getElementById("level-clear-stats");
  const winStats = document.getElementById("win-stats");
  const loseReason = document.getElementById("lose-reason");

  // ---------------------------------------------------------------------------
  // Procedural Web Audio Engine
  // ---------------------------------------------------------------------------
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.sfxEnabled = true;
      this.musicEnabled = true;
      this.droneOsc = null;
      this.droneGain = null;
      this.lastPingTime = 0;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume();
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Subtle submarine hull drone
      this.droneOsc = this.ctx.createOscillator();
      this.droneGain = this.ctx.createGain();
      this.droneOsc.type = "sine";
      this.droneOsc.frequency.value = 46;
      this.droneGain.gain.value = (!this.muted && this.musicEnabled) ? 0.035 : 0;
      this.droneOsc.connect(this.droneGain);
      this.droneGain.connect(this.ctx.destination);
      this.droneOsc.start();
    }

    updateMusicGain() {
      if (!this.droneGain || !this.ctx) return;
      const target = (!this.muted && this.musicEnabled) ? 0.035 : 0;
      this.droneGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    }

    toggleMute() {
      this.muted = !this.muted;
      this.updateMusicGain();
      btnMute.textContent = this.muted ? "🔇" : "🔊";
    }

    playTone(freq, duration, type = "sine", volume = 0.12, endFreq = null) {
      if (this.muted || !this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    fireHarpoon() {
      this.playTone(190, 0.18, "sawtooth", 0.14, 52);
      this.playTone(620, 0.06, "square", 0.05, 180);
    }

    ricochet() {
      this.playTone(1250, 0.12, "triangle", 0.11, 640);
    }

    relayHit() {
      this.playTone(440, 0.18, "sine", 0.12, 880);
      setTimeout(() => this.playTone(660, 0.25, "triangle", 0.09, 1320), 60);
    }

    gateUnlock() {
      this.playTone(160, 0.45, "sawtooth", 0.1, 320);
      setTimeout(() => this.playTone(520, 0.35, "sine", 0.12, 780), 120);
    }

    lurkerAlert() {
      this.playTone(210, 0.45, "sawtooth", 0.16, 75);
      this.playTone(340, 0.35, "square", 0.06, 95);
    }

    wallHit() {
      this.playTone(130, 0.09, "triangle", 0.08, 45);
    }

    bolometerPing(intensity) {
      if (this.muted || !this.ctx || intensity < 0.22) return;
      const now = performance.now();
      const interval = Math.max(95, 560 - intensity * 430);
      if (now - this.lastPingTime >= interval) {
        this.lastPingTime = now;
        this.playTone(520 + intensity * 680, 0.05, "sine", 0.02 + intensity * 0.045);
      }
    }

    win() {
      this.playTone(392, 0.22, "sine", 0.12);
      setTimeout(() => this.playTone(523.25, 0.22, "sine", 0.12), 140);
      setTimeout(() => this.playTone(659.25, 0.4, "triangle", 0.13), 280);
    }

    lose() {
      this.playTone(180, 0.35, "sawtooth", 0.14, 90);
      setTimeout(() => this.playTone(110, 0.55, "sawtooth", 0.16, 40), 180);
    }
  }

  const audio = new SoundEngine();

  // ---------------------------------------------------------------------------
  // Vector & Geometry Helpers
  // ---------------------------------------------------------------------------
  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function reflect(vx, vy, nx, ny) {
    const dot = vx * nx + vy * ny;
    return { x: vx - 2 * dot * nx, y: vy - 2 * dot * ny };
  }

  function pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    return { dist: Math.hypot(px - cx, py - cy), cx, cy, t };
  }

  // ---------------------------------------------------------------------------
  // Level Definitions (2 handcrafted horror/aim-puzzle sectors)
  // ---------------------------------------------------------------------------
  const LEVELS = [
    {
      name: "01",
      title: "Flooded Airlock",
      oxygenMax: 95,
      ammo: 7,
      windEnabled: false,
      tetherMaxLength: 420,
      tutorialText: "TUTORIAL: Aim with MOUSE • Press CLICK or [Q] to scan hidden Heat Sources (Map all 3!)",
      player: { x: 110, y: 315 },
      exit: { x: 870, y: 315, r: 24 },
      walls: [
        { x: 520, y: 120, w: 28, h: 170 },
        { x: 300, y: 370, w: 180, h: 24 }
      ],
      deflectors: [
        { x1: 680, y1: 88, x2: 790, y2: 148 },
        { x1: 230, y1: 500, x2: 360, y2: 500 }
      ],
      relays: [
        { x: 370, y: 165, r: 16 },
        { x: 640, y: 205, r: 16 },
        { x: 640, y: 465, r: 16 }
      ],
      heatSources: [
        { x: 255, y: 195 },
        { x: 485, y: 315 },
        { x: 740, y: 430 }
      ],
      winches: [
        { x: 110, y: 315 },
        { x: 590, y: 360 }
      ],
      tokens: [
        { x: 290, y: 260 },
        { x: 680, y: 350 }
      ],
      lurkers: [
        { x: 455, y: 310, vx: 0, vy: 72, r: 18, minY: 145, maxY: 340 }
      ]
    },
    {
      name: "02",
      title: "Reactor Core",
      oxygenMax: 75,
      ammo: 8,
      windEnabled: true,
      tetherMaxLength: 290,
      tutorialText: null,
      player: { x: 96, y: 470 },
      exit: { x: 870, y: 135, r: 24 },
      walls: [
        { x: 260, y: 200, w: 28, h: 240 },
        { x: 495, y: 60, w: 28, h: 215 },
        { x: 640, y: 320, w: 28, h: 210 },
        { x: 340, y: 375, w: 120, h: 22 }
      ],
      deflectors: [
        { x1: 110, y1: 120, x2: 225, y2: 88 },
        { x1: 775, y1: 490, x2: 885, y2: 410 },
        { x1: 350, y1: 505, x2: 470, y2: 505 }
      ],
      relays: [
        { x: 185, y: 245, r: 16 },
        { x: 395, y: 150, r: 16 },
        { x: 585, y: 455, r: 16 },
        { x: 770, y: 255, r: 16 }
      ],
      heatSources: [
        { x: 165, y: 175 },
        { x: 385, y: 145 },
        { x: 425, y: 455 },
        { x: 695, y: 190 },
        { x: 815, y: 430 }
      ],
      winches: [
        { x: 96, y: 470 },
        { x: 395, y: 245 },
        { x: 615, y: 295 },
        { x: 810, y: 345 }
      ],
      tokens: [
        { x: 78, y: 140 },
        { x: 882, y: 485 },
        { x: 545, y: 105 },
        { x: 720, y: 505 }
      ],
      lurkers: [
        { x: 390, y: 355, vx: 0, vy: 95, r: 18, minY: 220, maxY: 465 },
        { x: 745, y: 375, vx: 0, vy: -105, r: 18, minY: 165, maxY: 430 }
      ]
    }
  ];

  // ---------------------------------------------------------------------------
  // Responsive Game Resolution Setup
  // ---------------------------------------------------------------------------
  const BASE_WIDTH = 960;
  const BASE_HEIGHT = 580;

  function resizeCanvas() {
    const wrapper = document.getElementById("game-wrapper");
    const maxW = window.innerWidth * 0.98;
    const maxH = window.innerHeight * 0.96;
    const scale = Math.min(maxW / BASE_WIDTH, maxH / BASE_HEIGHT, 1.35);
    wrapper.style.width = `${Math.floor(BASE_WIDTH * scale)}px`;
    wrapper.style.height = `${Math.floor(BASE_HEIGHT * scale)}px`;
    canvas.width = BASE_WIDTH;
    canvas.height = BASE_HEIGHT;
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  // ---------------------------------------------------------------------------
  // Global Game State Variables
  // ---------------------------------------------------------------------------
  const gameState = {
    mode: "loading", // loading | title | levels | instructions | settings | playing | level_clear | win | lose
    levelIndex: 0,
    score: 0,
    totalTime: 0,
    totalShots: 0,
    isPaused: false,
    isMuted: false,
    shakeEnabled: true,
    fogIntensity: 0.7
  };

  // Animated background fog clouds
  const fogBanks = Array.from({ length: 8 }, (_, i) => ({
    x: (i / 8) * W + Math.random() * 120,
    y: HUD_HEIGHT + Math.random() * (H - HUD_HEIGHT),
    r: 140 + Math.random() * 160,
    vx: 10 + Math.random() * 16,
    vy: (Math.random() - 0.5) * 6,
    alpha: 0.08 + Math.random() * 0.08
  }));

  // Unified Keyboard & Mouse Input State
  const input = {
    keys: {},
    mouse: { x: W * 0.6, y: H * 0.5, down: false }
  };

  // ---------------------------------------------------------------------------
  // Bolometer Radiant Sensor (Core Feature)
  // ---------------------------------------------------------------------------
  const bolometer = {
    active: false,
    angle: 0,
    range: 250,
    cooldown: 0,
    pulseTimer: 0,
    detectedSources: []
  };

  // Wind Gust & Lightweight Token State
  const wind = {
    active: false,
    timer: 5.5,
    duration: 0,
    dirX: 1,
    dirY: 0,
    strength: 0
  };
  let tokens = [];
  let collectedTokens = 0;
  let lostTokens = 0;

  let heatSources = [];
  let winches = [];
  const tether = {
    connected: true,
    activeWinch: null,
    maxLength: 360,
    tension: 0,
    snapped: false,
    snapNoticeTimer: 0
  };

  function scanHeatSources() {
    let foundNew = false;
    for (const hs of heatSources) {
      const d = dist(player.x, player.y, hs.x, hs.y);
      if (d <= bolometer.range) {
        const angTo = Math.atan2(hs.y - player.y, hs.x - player.x);
        const diff = Math.abs(Math.atan2(Math.sin(angTo - bolometer.angle), Math.cos(angTo - bolometer.angle)));
        if (diff <= Math.PI * 0.42 || d < 85) {
          hs.intensity = Math.max(hs.intensity, Math.max(0.35, 1 - d / bolometer.range));
          if (!hs.mapped) {
            hs.mapped = true;
            bolometer.detectedSources.push(hs);
            foundNew = true;
            spawnParticles(hs.x, hs.y, "#ff6b4a", 18, 130);
          }
        }
      }
    }
    if (foundNew) {
      audio.relayHit();
      shake = 4;
    } else {
      audio.playTone(720, 0.14, "sine", 0.08, 420);
    }
    // Complete level automatically once all required heat sources are mapped
    if (heatSources.length > 0 && heatSources.every(h => h.mapped)) {
      audio.win();
      if (levelIndex + 1 < LEVELS.length) {
        levelClearStats.textContent = `All ${heatSources.length} heat sources mapped!  •  Time: ${totalTime.toFixed(1)}s`;
        setState("level_clear");
      } else {
        winStats.textContent = `All sectors & heat sources secured in ${totalTime.toFixed(1)}s • Score: ${gameState.score}`;
        setState("win");
      }
      return;
    }
    updateHUD();
  }

  function activateBolometer() {
    if (state !== "playing" || bolometer.cooldown > 0) return;
    bolometer.active = true;
    bolometer.pulseTimer = 0.45;
    scanHeatSources();
    bolometer.cooldown = 60;
  }

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  let state = "loading"; // loading | title | playing | level_clear | win | lose
  let levelIndex = 0;
  let level = null;
  let player = null;
  let relays = [];
  let lurkers = [];
  let particles = [];
  let debris = [];
  let harpoon = null;

  let mouse = { x: W * 0.6, y: H * 0.5 };
  let ammo = 0;
  let oxygen = 100;
  let maxOxygen = 100;
  let bolometerStrength = 0;
  let gateUnlocked = false;
  let shake = 0;
  let hitstop = 0;
  let totalTime = 0;
  let totalShots = 0;

  // Ambient marine snow / dust particles
  for (let i = 0; i < 48; i++) {
    debris.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 0.8 + Math.random() * 1.8,
      vy: 6 + Math.random() * 14,
      vx: (Math.random() - 0.5) * 6,
      alpha: 0.12 + Math.random() * 0.25
    });
  }

  function loadLevel(idx) {
    levelIndex = idx;
    const def = LEVELS[idx];
    level = def;
    player = {
      x: def.player.x,
      y: def.player.y,
      angle: 0,
      r: 16,
      speed: 195,
      animState: "idle", // idle | walking | firing
      animTime: 0,
      recoil: 0
    };
    relays = def.relays.map(r => ({ ...r, active: false, pulse: Math.random() * 6 }));
    lurkers = def.lurkers.map(l => ({ ...l, alert: 0, pulse: Math.random() * 6 }));
    // Load level-specific hidden heat sources
    const hsDefs = def.heatSources || def.relays;
    heatSources = hsDefs.map((hs, i) => ({
      id: i,
      x: hs.x,
      y: hs.y,
      radius: 26,
      mapped: false,
      intensity: 0
    }));
    bolometer.active = false;
    bolometer.cooldown = 0;
    bolometer.pulseTimer = 0;
    bolometer.detectedSources = [];
    // Initialize winch anchor points & level-specific tether maxLength
    winches = (def.winches || [{ x: def.player.x, y: def.player.y }]).map((w, i) => ({
      id: i, x: w.x, y: w.y, r: 13, damaged: false
    }));
    tether.connected = true;
    tether.activeWinch = winches[0];
    tether.maxLength = def.tetherMaxLength || 360;
    tether.tension = 0;
    tether.snapped = false;
    tether.snapNoticeTimer = 0;
    // Level-specific lightweight salvage tokens
    tokens = (def.tokens || []).map(tk => ({
      x: tk.x, y: tk.y, vx: 0, vy: 0, r: 9, collected: false, fallen: false, fallScale: 1
    }));
    collectedTokens = 0;
    lostTokens = 0;
    wind.active = false;
    wind.timer = 5.0;
    wind.duration = 0;
    wind.strength = 0;
    ammo = def.ammo;
    maxOxygen = def.oxygenMax;
    oxygen = maxOxygen;
    gateUnlocked = false;
    harpoon = null;
    particles = [];
    shake = 0;
    hitstop = 0;
    // Complete level automatically once all required heat sources are mapped
    if (heatSources.length > 0 && heatSources.every(h => h.mapped)) {
      audio.win();
      if (levelIndex + 1 < LEVELS.length) {
        levelClearStats.textContent = `All ${heatSources.length} heat sources mapped!  •  Time: ${totalTime.toFixed(1)}s`;
        setState("level_clear");
      } else {
        winStats.textContent = `All sectors & heat sources secured in ${totalTime.toFixed(1)}s • Score: ${gameState.score}`;
        setState("win");
      }
      return;
    }
    updateHUD();
  }

  function setState(newState) {
    state = newState;
    gameState.mode = newState;
    gameState.isPaused = (newState === "paused");
    screenLoading.classList.toggle("hidden", state !== "loading");
    screenTitle.classList.toggle("hidden", state !== "title");
    screenLevels.classList.toggle("hidden", state !== "levels");
    screenInstructions.classList.toggle("hidden", state !== "instructions");
    screenSettings.classList.toggle("hidden", state !== "settings");
    screenPause.classList.toggle("hidden", state !== "paused");
    screenLevelClear.classList.toggle("hidden", state !== "level_clear");
    screenWin.classList.toggle("hidden", state !== "win");
    screenLose.classList.toggle("hidden", state !== "lose");
    hudEl.classList.toggle("hidden", ["loading", "title", "levels", "instructions", "settings"].includes(state));
  }

  function spawnParticles(x, y, color, count = 14, speed = 150) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.3 + Math.random() * 0.85);
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.25 + Math.random() * 0.45,
        maxLife: 0.7,
        size: 1.5 + Math.random() * 2.5,
        color
      });
    }
  }

  function updateHUD() {
    if (!level) return;
    hudSector.textContent = `0${levelIndex + 1} / 0${LEVELS.length}`;
    const activeCount = relays.filter(r => r.active).length;
    hudRelays.textContent = gateUnlocked ? "EXIT OPEN" : `${activeCount} / ${relays.length}`;
    hudRelays.className = "hud-value " + (gateUnlocked ? "cyan" : "amber");
    hudAmmo.textContent = `${ammo}`;
    hudAmmo.className = "hud-value " + (ammo <= 2 ? "red" : "cyan");
    const oxPct = Math.max(0, (oxygen / maxOxygen) * 100);
    hudOxygenBar.style.width = `${oxPct}%`;
    const boloPct = Math.round(bolometerStrength * 100);
    hudBoloPct.textContent = bolometer.cooldown > 0 ? `CD ${Math.ceil(bolometer.cooldown)}` : `${boloPct}%`;
    hudBoloBar.style.width = `${boloPct}%`;
    if (hudHeatmap) {
      const mapped = heatSources.filter(h => h.mapped).length;
      hudHeatmap.textContent = `${mapped} / ${heatSources.length}`;
      hudHeatmap.className = "hud-value " + (mapped === heatSources.length && heatSources.length > 0 ? "cyan" : "amber");
    }
    if (hudWinch) {
      hudWinch.textContent = tether.connected ? "LINKED" : "SNAPPED";
      hudWinch.className = "hud-value " + (tether.connected ? "cyan" : "red");
    }
    if (hudWind) {
      hudWind.textContent = wind.active ? "GUST!" : "CALM";
      hudWind.className = "hud-value " + (wind.active ? "amber" : "");
    }
    if (hudTimer) {
      hudTimer.textContent = `${totalTime.toFixed(1)}s`;
    }
  }

  function fireHarpoon() {
    if (state !== "playing" || harpoon || ammo <= 0) return;
    ammo--;
    totalShots++;
    const speed = 690;
    harpoon = {
      x: player.x + Math.cos(player.angle) * 20,
      y: player.y + Math.sin(player.angle) * 20,
      vx: Math.cos(player.angle) * speed,
      vy: Math.sin(player.angle) * speed,
      bounces: 0,
      maxBounces: 3,
      life: 2.0,
      returning: false
    };
    shake = 4;
    player.recoil = 1.0;
    player.animState = "firing";
    audio.fireHarpoon();
    spawnParticles(harpoon.x, harpoon.y, "#44e0d0", 8, 90);
    // Complete level automatically once all required heat sources are mapped
    if (heatSources.length > 0 && heatSources.every(h => h.mapped)) {
      audio.win();
      if (levelIndex + 1 < LEVELS.length) {
        levelClearStats.textContent = `All ${heatSources.length} heat sources mapped!  •  Time: ${totalTime.toFixed(1)}s`;
        setState("level_clear");
      } else {
        winStats.textContent = `All sectors & heat sources secured in ${totalTime.toFixed(1)}s • Score: ${gameState.score}`;
        setState("win");
      }
      return;
    }
    updateHUD();
  }

  function failLevel(reason) {
    loseReason.textContent = reason;
    audio.lose();
    shake = 12;
    setState("lose");
  }

  // ---------------------------------------------------------------------------
  // Update Loop
  // ---------------------------------------------------------------------------
  function update(dt) {
    // Update animated fog banks
    for (const f of fogBanks) {
      f.x += (f.vx + (wind.active ? wind.dirX * wind.strength * 0.45 : 0)) * dt;
      f.y += (f.vy + (wind.active ? wind.dirY * wind.strength * 0.2 : 0)) * dt;
      if (f.x - f.r > W) f.x = -f.r;
      if (f.x + f.r < 0) f.x = W + f.r;
      if (f.y < HUD_HEIGHT - f.r) f.y = H + f.r;
      if (f.y > H + f.r) f.y = HUD_HEIGHT - f.r;
    }

    // Wind gust event controller (active on wind-enabled levels like Sector 02)
    if (state === "playing") {
      if (level && level.windEnabled) {
        if (!wind.active) {
          wind.timer -= dt;
          if (wind.timer <= 0) {
            wind.active = true;
            wind.duration = 2.6 + Math.random() * 1.4;
            wind.dirX = Math.random() < 0.5 ? 1 : -1;
            wind.dirY = (Math.random() - 0.5) * 0.35;
            wind.strength = 95 + Math.random() * 55;
            audio.playTone(95, 0.85, "sawtooth", 0.04, 58);
          }
        } else {
          wind.duration -= dt;
          if (wind.duration <= 0) {
            wind.active = false;
            wind.strength = 0;
            wind.timer = 6.5 + Math.random() * 4.0;
          }
        }
      } else {
        wind.active = false;
        wind.strength = 0;
      }

      // Lightweight token physics (pushed by wind, falling detection off dock)
      const dockMinX = 28, dockMaxX = W - 28, dockMinY = HUD_HEIGHT + 24, dockMaxY = H - 24;
      for (const tk of tokens) {
        if (tk.collected) continue;
        if (tk.fallen) {
          tk.fallScale = Math.max(0, tk.fallScale - dt * 1.8);
          continue;
        }
        if (wind.active) {
          tk.vx += wind.dirX * wind.strength * dt * 0.75;
          tk.vy += wind.dirY * wind.strength * dt * 0.75;
        }
        tk.x += tk.vx * dt;
        tk.y += tk.vy * dt;
        tk.vx *= 0.94;
        tk.vy *= 0.94;

        // Pickup detection
        if (dist(player.x, player.y, tk.x, tk.y) < player.r + tk.r + 4) {
          tk.collected = true;
          collectedTokens++;
          gameState.score += 100;
          audio.relayHit();
          spawnParticles(tk.x, tk.y, "#44e0d0", 12, 110);
          continue;
        }

        // Falling off dock edge detection
        if (tk.x < dockMinX || tk.x > dockMaxX || tk.y < dockMinY || tk.y > dockMaxY) {
          tk.fallen = true;
          lostTokens++;
          audio.wallHit();
          spawnParticles(tk.x, tk.y, "#ffb347", 10, 80);
        }
      }
    }

    // Update drifting debris
    for (const d of debris) {
      d.y += d.vy * dt;
      d.x += (d.vx + (wind.active ? wind.dirX * wind.strength * 0.8 : 0)) * dt;
      if (d.y > H) { d.y = HUD_HEIGHT; d.x = Math.random() * W; }
      if (d.x < 0) d.x = W;
      if (d.x > W) d.x = 0;
    }

    if (state !== "playing") return;

    if (hitstop > 0) {
      hitstop -= dt;
      return;
    }

    totalTime += dt;
    oxygen -= dt;
    if (oxygen <= 0) {
      oxygen = 0;
      updateHUD();
      failLevel("Oxygen depleted. The abyss claimed you.");
      return;
    }

    // Player movement (W / 1 = forward/up, S = back/down, A = left, D = right)
    let moveX = 0;
    let moveY = 0;
    if (input.keys["KeyW"] || input.keys["Digit1"] || input.keys["ArrowUp"]) moveY -= 1;
    if (input.keys["KeyS"] || input.keys["ArrowDown"]) moveY += 1;
    if (input.keys["KeyA"] || input.keys["ArrowLeft"]) moveX -= 1;
    if (input.keys["KeyD"] || input.keys["ArrowRight"]) moveX += 1;

    const moving = moveX !== 0 || moveY !== 0;
    if (moving) {
      const len = Math.hypot(moveX, moveY) || 1;
      player.x += (moveX / len) * player.speed * dt;
      player.y += (moveY / len) * player.speed * dt;
    }

    // Platform boundaries clamping
    player.x = Math.max(14 + player.r, Math.min(W - 14 - player.r, player.x));
    player.y = Math.max(HUD_HEIGHT + 12 + player.r, Math.min(H - 14 - player.r, player.y));

    // Circle vs AABB wall collision resolution (smooth wall sliding)
    for (const w of level.walls) {
      const closestX = Math.max(w.x, Math.min(player.x, w.x + w.w));
      const closestY = Math.max(w.y, Math.min(player.y, w.y + w.h));
      const dx = player.x - closestX;
      const dy = player.y - closestY;
      const d = Math.hypot(dx, dy);
      if (d < player.r && d > 0.0001) {
        const push = player.r - d;
        player.x += (dx / d) * push;
        player.y += (dy / d) * push;
      }
    }

    // Animation state machine
    if (player.recoil > 0) {
      player.recoil = Math.max(0, player.recoil - dt * 5);
      player.animState = "firing";
    } else {
      player.animState = moving ? "walking" : "idle";
    }
    player.animTime += dt * (moving ? 9.5 : 2.6);

    // Aim angle
    player.angle = Math.atan2(mouse.y - player.y, mouse.x - player.x);
    bolometer.angle = player.angle;

    // Bolometer cooldown & pulse decay
    if (bolometer.cooldown > 0) bolometer.cooldown = Math.max(0, bolometer.cooldown - dt * 60);
    if (bolometer.pulseTimer > 0) {
      bolometer.pulseTimer = Math.max(0, bolometer.pulseTimer - dt);
      if (bolometer.pulseTimer === 0) bolometer.active = false;
    }

    // Tether cable tension & snapping event
    if (tether.connected && tether.activeWinch) {
      const cableDist = dist(player.x, player.y, tether.activeWinch.x, tether.activeWinch.y);
      tether.tension = Math.min(1, cableDist / tether.maxLength);
      if (cableDist >= tether.maxLength) {
        // Cable snapped! Player must reposition sensor to another available winch node.
        tether.connected = false;
        tether.snapped = true;
        tether.activeWinch.damaged = true;
        tether.snapNoticeTimer = 3.2;
        audio.lurkerAlert();
        shake = 9;
        spawnParticles(
          (player.x + tether.activeWinch.x) / 2,
          (player.y + tether.activeWinch.y) / 2,
          "#ffb347", 24, 210
        );
      }
    } else if (tether.snapNoticeTimer > 0) {
      tether.snapNoticeTimer = Math.max(0, tether.snapNoticeTimer - dt);
    }

    // Bolometer thermal scanning along aim ray
    const dirX = Math.cos(player.angle);
    const dirY = Math.sin(player.angle);
    let maxSignal = 0;
    const targets = [];
    for (const r of relays) {
      if (!r.active) targets.push({ x: r.x, y: r.y, boost: 1.0 });
    }
    if (gateUnlocked) targets.push({ x: level.exit.x, y: level.exit.y, boost: 1.15 });
    for (const l of lurkers) targets.push({ x: l.x, y: l.y, boost: 0.9 });

    for (const t of targets) {
      const tx = t.x - player.x;
      const ty = t.y - player.y;
      const proj = tx * dirX + ty * dirY;
      if (proj > 0) {
        const perp = Math.abs(tx * -dirY + ty * dirX);
        const coneWidth = 55 + proj * 0.14;
        if (perp < coneWidth) {
          const angScore = 1 - perp / coneWidth;
          const distScore = Math.max(0.25, 1 - proj / 950);
          maxSignal = Math.max(maxSignal, angScore * distScore * t.boost);
        }
      }
    }
    bolometerStrength += (Math.min(1, maxSignal) - bolometerStrength) * Math.min(1, dt * 10);
    audio.bolometerPing(bolometerStrength);

    // Pulse relays
    for (const r of relays) r.pulse += dt * (r.active ? 2 : 5);

    // Update lurkers
    for (const l of lurkers) {
      l.pulse += dt * 4;
      l.y += l.vy * dt;
      if (l.y < l.minY) { l.y = l.minY; l.vy = Math.abs(l.vy); }
      if (l.y > l.maxY) { l.y = l.maxY; l.vy = -Math.abs(l.vy); }
      if (l.alert > 0) l.alert = Math.max(0, l.alert - dt * 1.4);
    }

    // Update harpoon physics
    if (harpoon) {
      if (!harpoon.returning) {
        harpoon.life -= dt;
        const subSteps = 3;
        const sDt = dt / subSteps;

        for (let s = 0; s < subSteps; s++) {
          if (!harpoon || harpoon.returning) break;
          harpoon.x += harpoon.vx * sDt;
          harpoon.y += harpoon.vy * sDt;

          // Arena boundary bounce
          if (harpoon.x < 14 || harpoon.x > W - 14) {
            harpoon.vx *= -1;
            harpoon.x = Math.max(14, Math.min(W - 14, harpoon.x));
            harpoon.bounces++;
            audio.wallHit();
            spawnParticles(harpoon.x, harpoon.y, "#ffb347", 6, 90);
          }
          if (harpoon.y < HUD_HEIGHT + 12 || harpoon.y > H - 14) {
            harpoon.vy *= -1;
            harpoon.y = Math.max(HUD_HEIGHT + 12, Math.min(H - 14, harpoon.y));
            harpoon.bounces++;
            audio.wallHit();
            spawnParticles(harpoon.x, harpoon.y, "#ffb347", 6, 90);
          }

          // Deflector plates (ricochet with metallic clang + spark burst)
          for (const d of level.deflectors) {
            const hit = pointToSegmentDist(harpoon.x, harpoon.y, d.x1, d.y1, d.x2, d.y2);
            if (hit.dist < 9) {
              const dx = d.x2 - d.x1;
              const dy = d.y2 - d.y1;
              const len = Math.hypot(dx, dy) || 1;
              let nx = -dy / len;
              let ny = dx / len;
              if (harpoon.vx * nx + harpoon.vy * ny > 0) { nx = -nx; ny = -ny; }
              const ref = reflect(harpoon.vx, harpoon.vy, nx, ny);
              harpoon.vx = ref.x;
              harpoon.vy = ref.y;
              harpoon.x = hit.cx + nx * 11;
              harpoon.y = hit.cy + ny * 11;
              harpoon.bounces++;
              shake = 5;
              audio.ricochet();
              spawnParticles(hit.cx, hit.cy, "#44e0d0", 14, 180);
              break;
            }
          }

          // Solid walls
          for (const w of level.walls) {
            if (harpoon.x > w.x - 4 && harpoon.x < w.x + w.w + 4 &&
                harpoon.y > w.y - 4 && harpoon.y < w.y + w.h + 4) {
              harpoon.returning = true;
              audio.wallHit();
              spawnParticles(harpoon.x, harpoon.y, "#9fb4bf", 10, 110);
              break;
            }
          }

          // Check relay hits
          for (const r of relays) {
            if (!r.active && dist(harpoon.x, harpoon.y, r.x, r.y) < r.r + 7) {
              r.active = true;
              hitstop = 0.045;
              shake = 7;
              audio.relayHit();
              spawnParticles(r.x, r.y, "#ffb347", 22, 200);
              harpoon.returning = true;

              if (relays.every(rl => rl.active)) {
                gateUnlocked = true;
                audio.gateUnlock();
                spawnParticles(level.exit.x, level.exit.y, "#44e0d0", 28, 220);
              }
              break;
            }
          }

          // Check exit release switch (when unlocked)
          if (gateUnlocked && dist(harpoon.x, harpoon.y, level.exit.x, level.exit.y) < level.exit.r + 8) {
            audio.win();
            spawnParticles(level.exit.x, level.exit.y, "#44e0d0", 36, 240);
            harpoon = null;
            if (levelIndex + 1 < LEVELS.length) {
              levelClearStats.textContent = `Time: ${totalTime.toFixed(1)}s  •  Shots Fired: ${totalShots}`;
              setState("level_clear");
            } else {
              winStats.textContent = `All sectors secured in ${totalTime.toFixed(1)}s with ${totalShots} harpoons fired.`;
              setState("win");
            }
            return;
          }

          // Check Lurker collision (horror threat!)
          for (const l of lurkers) {
            if (dist(harpoon.x, harpoon.y, l.x, l.y) < l.r + 6) {
              l.alert = 1;
              audio.lurkerAlert();
              spawnParticles(l.x, l.y, "#ff4757", 28, 220);
              harpoon = null;
              failLevel("Your harpoon alerted a Thermal Lurker in the dark.");
              return;
            }
          }

          if (harpoon && (harpoon.bounces > harpoon.maxBounces || harpoon.life <= 0)) {
            harpoon.returning = true;
          }
        }
      } else {
        // Reel back to player
        const dx = player.x - harpoon.x;
        const dy = player.y - harpoon.y;
        const d = Math.hypot(dx, dy);
        if (d < 22) {
          harpoon = null;
          if (ammo === 0) {
            failLevel("Out of harpoons. Bulkhead remains sealed.");
            return;
          }
        } else {
          const reelSpeed = 820;
          harpoon.x += (dx / d) * reelSpeed * dt;
          harpoon.y += (dy / d) * reelSpeed * dt;
        }
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (shake > 0) shake = Math.max(0, shake - dt * 28);
    // Complete level automatically once all required heat sources are mapped
    if (heatSources.length > 0 && heatSources.every(h => h.mapped)) {
      audio.win();
      if (levelIndex + 1 < LEVELS.length) {
        levelClearStats.textContent = `All ${heatSources.length} heat sources mapped!  •  Time: ${totalTime.toFixed(1)}s`;
        setState("level_clear");
      } else {
        winStats.textContent = `All sectors & heat sources secured in ${totalTime.toFixed(1)}s • Score: ${gameState.score}`;
        setState("win");
      }
      return;
    }
    updateHUD();
  }

  // ---------------------------------------------------------------------------
  // Rendering Pipeline
  // ---------------------------------------------------------------------------
  function render() {
    ctx.save();
    if (shake > 0 && gameState.shakeEnabled) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }

    // Deep twilight Sky-Whale storm background gradient
    const skyGrad = ctx.createLinearGradient(0, HUD_HEIGHT, 0, H);
    skyGrad.addColorStop(0, "#050b14");
    skyGrad.addColorStop(0.55, "#0a1724");
    skyGrad.addColorStop(1, "#04090f");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, HUD_HEIGHT, W, H - HUD_HEIGHT);

    // Distant drifting background clouds (parallax silhouettes)
    const nowSec = performance.now() / 1000;
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 210 + nowSec * (8 + i * 2)) % (W + 260)) - 130;
      const cy = HUD_HEIGHT + 90 + (i % 3) * 145;
      ctx.fillStyle = "rgba(18, 36, 52, 0.38)";
      ctx.beginPath();
      ctx.ellipse(cx, cy, 110 + (i % 2) * 35, 36, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 48, cy + 12, 62, 24, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 52, cy + 10, 68, 26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Floating cloud platforms beneath the sky-whale dock
    const cloudBob = Math.sin(nowSec * 0.9) * 4;
    const dockCloudSpots = [
      { x: 135, y: 315 + cloudBob, rx: 120, ry: 55 },
      { x: 480, y: 300 - cloudBob * 0.7, rx: 220, ry: 72 },
      { x: 830, y: 290 + cloudBob * 0.8, rx: 135, ry: 58 }
    ];
    for (const c of dockCloudSpots) {
      const cg = ctx.createRadialGradient(c.x, c.y - 10, 12, c.x, c.y, c.rx);
      cg.addColorStop(0, "rgba(72, 108, 128, 0.32)");
      cg.addColorStop(1, "rgba(10, 22, 32, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wooden sky-whale dock deck & planks
    const dockX = 28;
    const dockY = HUD_HEIGHT + 24;
    const dockW = W - 56;
    const dockH = H - HUD_HEIGHT - 48;
    ctx.fillStyle = "#1a1410";
    ctx.fillRect(dockX, dockY, dockW, dockH);
    ctx.strokeStyle = "#3d2c20";
    ctx.lineWidth = 3;
    ctx.strokeRect(dockX, dockY, dockW, dockH);

    // Timber plank seams & iron rivets
    ctx.strokeStyle = "rgba(8, 6, 4, 0.65)";
    ctx.lineWidth = 1.5;
    for (let py = dockY + 26; py < dockY + dockH; py += 26) {
      ctx.beginPath();
      ctx.moveTo(dockX, py);
      ctx.lineTo(dockX + dockW, py);
      ctx.stroke();
      // Subtle iron rivets
      ctx.fillStyle = "rgba(110, 125, 132, 0.3)";
      for (let rx = dockX + 60; rx < dockX + dockW; rx += 140) {
        ctx.fillRect(rx, py - 5, 3, 3);
      }
    }

    // Industrial machinery: rotating gear wheels on dock corners
    const gears = [
      { x: 64, y: HUD_HEIGHT + 58, r: 22, speed: 0.45 },
      { x: W - 64, y: H - 56, r: 26, speed: -0.35 }
    ];
    for (const g of gears) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(nowSec * g.speed);
      ctx.strokeStyle = "#4c5f68";
      ctx.fillStyle = "#1c282e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, g.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let t = 0; t < 8; t++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = "#4c5f68";
        ctx.fillRect(-3.5, -g.r - 5, 7, 7);
      }
      ctx.fillStyle = "#0f171b";
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Decorative environmental objects: coiled ropes, mooring bollards & warm lanterns
    const lanterns = [
      { x: 110, y: HUD_HEIGHT + 44 },
      { x: 480, y: HUD_HEIGHT + 44 },
      { x: 850, y: HUD_HEIGHT + 44 },
      { x: 110, y: H - 44 },
      { x: 850, y: H - 44 }
    ];
    for (const lt of lanterns) {
      const flicker = 0.78 + Math.sin(nowSec * 11 + lt.x) * 0.14 + Math.cos(nowSec * 23 + lt.y) * 0.08;
      const lg = ctx.createRadialGradient(lt.x, lt.y, 2, lt.x, lt.y, 74 * flicker);
      lg.addColorStop(0, `rgba(255, 179, 71, ${0.30 * flicker})`);
      lg.addColorStop(1, "rgba(255, 179, 71, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lt.x, lt.y, 74 * flicker, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffb347";
      ctx.beginPath();
      ctx.arc(lt.x, lt.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active wind gust streaks
    if (wind.active) {
      ctx.save();
      ctx.strokeStyle = "rgba(180, 230, 240, 0.22)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 12; i++) {
        const wy = HUD_HEIGHT + 40 + ((i * 45 + nowSec * 18) % (H - HUD_HEIGHT - 60));
        const wx = ((i * 170 + nowSec * 480 * wind.dirX) % W + W) % W;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + wind.dirX * 58, wy + wind.dirY * 18);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Lightweight salvage tokens
    for (const tk of tokens) {
      if (tk.collected || (tk.fallen && tk.fallScale <= 0.02)) continue;
      ctx.save();
      ctx.translate(tk.x, tk.y);
      ctx.scale(tk.fallScale, tk.fallScale);
      ctx.globalAlpha = tk.fallen ? tk.fallScale : 1;
      ctx.fillStyle = "#ffb347";
      ctx.strokeStyle = "#fff1cc";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, tk.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Mooring bollards & coiled rope on left/right edges
    const bollards = [
      { x: 44, y: 210 }, { x: 44, y: 410 },
      { x: W - 44, y: 210 }, { x: W - 44, y: 410 }
    ];
    for (const b of bollards) {
      ctx.fillStyle = "#2f3d44";
      ctx.strokeStyle = "#6c818c";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.strokeStyle = "#8a6d4b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(82, H - 56, 12, 0, Math.PI * 2);
    ctx.arc(82, H - 56, 7, 0, Math.PI * 2);
    ctx.stroke();

    // Animated background fog clouds
    for (const f of fogBanks) {
      const fg = ctx.createRadialGradient(f.x, f.y, 10, f.x, f.y, f.r);
      const a = f.alpha * gameState.fogIntensity;
      fg.addColorStop(0, `rgba(68, 128, 138, ${a})`);
      fg.addColorStop(1, "rgba(6, 16, 23, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drifting marine snow
    for (const d of debris) {
      ctx.fillStyle = `rgba(180, 225, 235, ${d.alpha})`;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
    }

    if (level) {
      // Industrial machinery crates & bulkhead walls (with collision)
      for (const w of level.walls) {
        ctx.fillStyle = "#211d1a";
        ctx.fillRect(w.x, w.y, w.w, w.h);
        ctx.strokeStyle = "#5c4a38";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(w.x, w.y, w.w, w.h);
        // Diagonal steel cross-bracing
        ctx.strokeStyle = "rgba(92, 114, 126, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(w.x + 4, w.y + 4);
        ctx.lineTo(w.x + w.w - 4, w.y + w.h - 4);
        ctx.moveTo(w.x + w.w - 4, w.y + 4);
        ctx.lineTo(w.x + 4, w.y + w.h - 4);
        ctx.stroke();
      }

      // Steel deflector plates
      for (const d of level.deflectors) {
        ctx.save();
        ctx.strokeStyle = "#44e0d0";
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.shadowColor = "#44e0d0";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(d.x1, d.y1);
        ctx.lineTo(d.x2, d.y2);
        ctx.stroke();
        ctx.restore();
      }

      // Relays
      for (const r of relays) {
        const glow = r.active ? "#44e0d0" : "#ffb347";
        const pulseR = r.r + 4 + Math.sin(r.pulse) * 3;
        ctx.save();
        ctx.strokeStyle = glow;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.45;
        ctx.beginPath(); ctx.arc(r.x, r.y, pulseR, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = r.active ? "#13474a" : "#3b2710";
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(r.x, r.y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // Exit bulkhead switch
      const ex = level.exit;
      ctx.save();
      const exColor = gateUnlocked ? "#44e0d0" : "#445c68";
      ctx.strokeStyle = exColor;
      ctx.lineWidth = 3;
      if (gateUnlocked) {
        ctx.shadowColor = "#44e0d0";
        ctx.shadowBlur = 16;
      }
      ctx.beginPath(); ctx.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = gateUnlocked ? "rgba(68, 224, 208, 0.2)" : "rgba(20, 32, 40, 0.65)";
      ctx.fill();
      ctx.fillStyle = exColor;
      ctx.font = "bold 10px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(gateUnlocked ? "EXIT" : "LOCK", ex.x, ex.y + 4);
      ctx.restore();

      // Lurkers (thermal signatures)
      for (const l of lurkers) {
        ctx.save();
        const lr = l.r + Math.sin(l.pulse) * 2.5;
        ctx.strokeStyle = "rgba(255, 71, 87, 0.7)";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(l.x, l.y, lr + 4, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = "#2b0d14";
        ctx.beginPath(); ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#ff4757";
        ctx.stroke();
        // Glowing eyes
        ctx.fillStyle = "#ff4757";
        ctx.beginPath();
        ctx.arc(l.x - 5, l.y - 3, 2.6, 0, Math.PI * 2);
        ctx.arc(l.x + 5, l.y - 3, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Winch anchor points & sensor tether cable
      for (const wn of winches) {
        const isCurrent = tether.connected && tether.activeWinch === wn;
        const wColor = wn.damaged ? "#ff4757" : (isCurrent ? "#44e0d0" : "#ffb347");
        ctx.save();
        ctx.fillStyle = "#1a2329";
        ctx.strokeStyle = wColor;
        ctx.lineWidth = isCurrent ? 3 : 2;
        ctx.beginPath();
        ctx.arc(wn.x, wn.y, wn.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = wColor;
        ctx.beginPath();
        ctx.arc(wn.x, wn.y, 4, 0, Math.PI * 2);
        ctx.fill();
        if (!tether.connected && !wn.damaged && state === "playing" && dist(player.x, player.y, wn.x, wn.y) < 68) {
          ctx.font = "bold 10px Consolas, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = "#44e0d0";
          ctx.fillText("[E] RECONNECT", wn.x, wn.y - 20);
        }
        ctx.restore();
      }

      if (tether.connected && tether.activeWinch) {
        const ax = tether.activeWinch.x;
        const ay = tether.activeWinch.y;
        const sag = (1 - tether.tension) * 28;
        const jitter = tether.tension > 0.72 ? (Math.random() - 0.5) * 4 : 0;
        const midX = (ax + player.x) / 2 + jitter;
        const midY = (ay + player.y) / 2 + sag + jitter;
        const tColor = tether.tension > 0.8 ? "#ff4757" : (tether.tension > 0.55 ? "#ffb347" : "#44e0d0");
        ctx.save();
        ctx.strokeStyle = tColor;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(midX, midY, player.x, player.y);
        ctx.stroke();
        ctx.restore();
      } else if (tether.snapped && state === "playing") {
        ctx.save();
        ctx.font = "bold 12px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#ff4757";
        ctx.fillText("TETHER SNAPPED — RECONNECT AT AN AVAILABLE WINCH [E]", W / 2, HUD_HEIGHT + 22);
        ctx.restore();
      }

      // Hidden & mapped heat sources (heat intensity visualization)
      for (const hs of heatSources) {
        if (hs.mapped || hs.intensity > 0.05) {
          const pulse = 0.85 + Math.sin(nowSec * 5 + hs.id) * 0.15;
          const rGlow = hs.radius * (1.2 + hs.intensity) * pulse;
          const hg = ctx.createRadialGradient(hs.x, hs.y, 2, hs.x, hs.y, rGlow);
          hg.addColorStop(0, "rgba(255, 71, 87, 0.72)");
          hg.addColorStop(0.5, "rgba(255, 179, 71, 0.35)");
          hg.addColorStop(1, "rgba(255, 179, 71, 0)");
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(hs.x, hs.y, rGlow, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 179, 71, 0.8)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(hs.x, hs.y, hs.radius * 0.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Bolometer radiant scan cone & expanding pulse ring
      if (bolometer.active && bolometer.pulseTimer > 0) {
        const progress = 1 - bolometer.pulseTimer / 0.45;
        const rNow = bolometer.range * progress;
        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.rotate(bolometer.angle);
        ctx.fillStyle = `rgba(68, 224, 208, ${0.18 * (1 - progress)})`;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, rNow, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(255, 179, 71, ${0.75 * (1 - progress)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, rNow, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
        ctx.restore();
      }

      // Guided sensor tutorial banner on Level 01
      if (state === "playing" && level.tutorialText) {
        ctx.save();
        ctx.fillStyle = "rgba(4, 14, 22, 0.78)";
        ctx.fillRect(W / 2 - 285, HUD_HEIGHT + 8, 570, 22);
        ctx.strokeStyle = "rgba(68, 224, 208, 0.45)";
        ctx.lineWidth = 1;
        ctx.strokeRect(W / 2 - 285, HUD_HEIGHT + 8, 570, 22);
        ctx.font = "bold 11px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#44e0d0";
        ctx.fillText(level.tutorialText, W / 2, HUD_HEIGHT + 23);
        ctx.restore();
      }

      // Bolometer laser/aim guide
      if (state === "playing" && !harpoon) {
        ctx.save();
        ctx.setLineDash([7, 7]);
        ctx.strokeStyle = `rgba(68, 224, 208, ${0.22 + bolometerStrength * 0.45})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(player.x, player.y);
        ctx.lineTo(player.x + Math.cos(player.angle) * 240, player.y + Math.sin(player.angle) * 240);
        ctx.stroke();
        ctx.restore();
      }

      // Harpoon cable & spear
      if (harpoon) {
        ctx.save();
        ctx.strokeStyle = "rgba(180, 235, 240, 0.65)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(player.x, player.y);
        ctx.lineTo(harpoon.x, harpoon.y);
        ctx.stroke();

        const ang = Math.atan2(harpoon.vy, harpoon.vx);
        ctx.translate(harpoon.x, harpoon.y);
        ctx.rotate(ang);
        ctx.fillStyle = "#e8faff";
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-8, -4.5);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-8, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Player diver sprite (animated idle / walking / firing states)
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      const isWalking = player.animState === "walking";
      const stride = isWalking ? Math.sin(player.animTime) * 5.5 : 0;
      const bob = player.animState === "idle" ? 1 + Math.sin(player.animTime) * 0.035 : 1;
      const recoilOffset = player.recoil * 5;
      ctx.scale(bob, bob);

      // Animated boots/fins
      ctx.fillStyle = "#0e1d26";
      ctx.strokeStyle = "#2b4d63";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-8 + stride, -15, 11, 7, 3);
      ctx.roundRect(-8 - stride, 8, 11, 7, 3);
      ctx.fill();
      ctx.stroke();

      // Rear oxygen tank
      ctx.fillStyle = "#ffb347";
      ctx.strokeStyle = "#6e4612";
      ctx.beginPath();
      ctx.roundRect(-18, -9, 9, 18, 4);
      ctx.fill();
      ctx.stroke();

      // Suit torso & shoulders
      ctx.fillStyle = "#162d38";
      ctx.strokeStyle = "#44e0d0";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, player.r - 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Helmet glass visor
      ctx.fillStyle = "rgba(68, 224, 208, 0.55)";
      ctx.beginPath();
      ctx.arc(6, 0, 5.5, -Math.PI * 0.55, Math.PI * 0.55);
      ctx.fill();

      // Harpoon launcher barrel with recoil
      ctx.fillStyle = "#8aa9b5";
      ctx.fillRect(6 - recoilOffset, -3.5, 18, 7);
      ctx.fillStyle = "#44e0d0";
      ctx.fillRect(21 - recoilOffset, -2, 3, 4);
      ctx.restore();

      // Contextual [E] interact prompt for nearby relay or unlocked exit
      if (state === "playing") {
        let promptTarget = null;
        for (const r of relays) {
          if (!r.active && dist(player.x, player.y, r.x, r.y) < 58) promptTarget = r;
        }
        if (gateUnlocked && dist(player.x, player.y, level.exit.x, level.exit.y) < 64) {
          promptTarget = level.exit;
        }
        if (promptTarget) {
          ctx.save();
          ctx.font = "bold 11px Consolas, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = "#44e0d0";
          ctx.fillText("[E] INTERACT", promptTarget.x, promptTarget.y - promptTarget.r - 12);
          ctx.restore();
        }
      }

      // Particles
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      // Dynamic darkness vignette + directional headlamp cone
      ctx.save();
      const grad = ctx.createRadialGradient(
        player.x, player.y, 48,
        player.x, player.y, 420
      );
      grad.addColorStop(0, "rgba(0, 0, 0, 0)");
      grad.addColorStop(0.55, `rgba(2, 6, 10, ${0.48 * gameState.fogIntensity})`);
      grad.addColorStop(1, `rgba(1, 3, 6, ${Math.min(0.92, 0.35 + gameState.fogIntensity * 0.55)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, HUD_HEIGHT, W, H - HUD_HEIGHT);
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Main Loop
  // ---------------------------------------------------------------------------
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------------------
  // Input & Event Wiring
  // ---------------------------------------------------------------------------
  function updateMouse(e) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * W;
    mouse.y = ((e.clientY - rect.top) / rect.height) * H;
    input.mouse.x = mouse.x;
    input.mouse.y = mouse.y;
  }

  canvas.addEventListener("mousemove", updateMouse);
  canvas.addEventListener("mousedown", (e) => {
    input.mouse.down = true;
    audio.init();
    updateMouse(e);
    activateBolometer();
    if (e.button === 0) fireHarpoon();
  });
  window.addEventListener("mouseup", () => {
    input.mouse.down = false;
  });

  function interactNearest() {
    if (state !== "playing") return;
    // Reconnect sensor tether to an available winch node when snapped
    if (!tether.connected) {
      for (const wn of winches) {
        if (!wn.damaged && dist(player.x, player.y, wn.x, wn.y) < 68) {
          tether.connected = true;
          tether.snapped = false;
          tether.activeWinch = wn;
          tether.tension = 0;
          audio.gateUnlock();
          spawnParticles(wn.x, wn.y, "#44e0d0", 16, 130);
          return;
        }
      }
    }
    for (const r of relays) {
      if (!r.active && dist(player.x, player.y, r.x, r.y) < 58) {
        r.active = true;
        audio.relayHit();
        spawnParticles(r.x, r.y, "#ffb347", 20, 180);
        if (relays.every(rl => rl.active)) {
          gateUnlocked = true;
          audio.gateUnlock();
          spawnParticles(level.exit.x, level.exit.y, "#44e0d0", 28, 220);
        }
        updateHUD();
        return;
      }
    }
    if (gateUnlocked && dist(player.x, player.y, level.exit.x, level.exit.y) < 64) {
      audio.win();
      if (levelIndex + 1 < LEVELS.length) {
        levelClearStats.textContent = `Time: ${totalTime.toFixed(1)}s  •  Shots Fired: ${totalShots}`;
        setState("level_clear");
      } else {
        winStats.textContent = `All sectors secured in ${totalTime.toFixed(1)}s with ${totalShots} harpoons fired.`;
        setState("win");
      }
    }
  }

  window.addEventListener("keydown", (e) => {
    input.keys[e.code] = true;
    if (e.code === "Escape") {
      if (state === "playing") setState("paused");
      else if (state === "paused") setState("playing");
    } else if (e.code === "KeyE") {
      audio.init();
      interactNearest();
    } else if (e.code === "KeyQ") {
      audio.init();
      activateBolometer();
    } else if (e.code === "Space") {
      e.preventDefault();
      audio.init();
      fireHarpoon();
    } else if (e.key === "r" || e.key === "R") {
      if (state === "playing" || state === "lose" || state === "paused") {
        loadLevel(levelIndex);
        setState("playing");
      }
    } else if (e.key === "m" || e.key === "M") {
      audio.init();
      audio.toggleMute();
      gameState.isMuted = audio.muted;
    }
  });
  window.addEventListener("keyup", (e) => {
    input.keys[e.code] = false;
  });

  document.getElementById("btn-start").addEventListener("click", () => {
    audio.init();
    totalTime = 0;
    totalShots = 0;
    loadLevel(0);
    setState("playing");
  });

  document.getElementById("btn-next-level").addEventListener("click", () => {
    audio.init();
    loadLevel(levelIndex + 1);
    setState("playing");
  });

  document.getElementById("btn-play-again").addEventListener("click", () => {
    audio.init();
    totalTime = 0;
    totalShots = 0;
    loadLevel(0);
    setState("playing");
  });

  document.getElementById("btn-retry").addEventListener("click", () => {
    audio.init();
    loadLevel(levelIndex);
    setState("playing");
  });

  // Pause overlay buttons
  document.getElementById("btn-resume").addEventListener("click", () => setState("playing"));
  document.getElementById("btn-pause-restart").addEventListener("click", () => {
    audio.init();
    loadLevel(levelIndex);
    setState("playing");
  });
  document.getElementById("btn-pause-menu").addEventListener("click", () => setState("title"));

  btnPauseHud.addEventListener("click", () => {
    if (state === "playing") setState("paused");
    else if (state === "paused") setState("playing");
  });

  btnMute.addEventListener("click", () => {
    audio.init();
    audio.toggleMute();
  });

  btnRestartHud.addEventListener("click", () => {
    audio.init();
    loadLevel(levelIndex);
    setState("playing");
  });

  // Menu navigation buttons
  document.getElementById("btn-levels").addEventListener("click", () => setState("levels"));
  document.getElementById("btn-instructions").addEventListener("click", () => setState("instructions"));
  document.getElementById("btn-settings").addEventListener("click", () => setState("settings"));
  document.querySelectorAll("[data-back]").forEach(btn => {
    btn.addEventListener("click", () => setState(btn.dataset.back));
  });
  document.querySelectorAll(".level-card").forEach(card => {
    card.addEventListener("click", () => {
      audio.init();
      totalTime = 0;
      totalShots = 0;
      loadLevel(Number(card.dataset.level));
      setState("playing");
    });
  });

  // Settings controls
  document.getElementById("opt-sfx").addEventListener("change", (e) => {
    audio.sfxEnabled = e.target.checked;
  });
  document.getElementById("opt-music").addEventListener("change", (e) => {
    audio.init();
    audio.musicEnabled = e.target.checked;
    audio.updateMusicGain();
  });
  document.getElementById("opt-shake").addEventListener("change", (e) => {
    gameState.shakeEnabled = e.target.checked;
  });
  document.getElementById("opt-fog").addEventListener("input", (e) => {
    gameState.fogIntensity = Number(e.target.value);
  });

  // ---------------------------------------------------------------------------
  // Loading Sequence & Boot
  // ---------------------------------------------------------------------------
  function initGame() {
    loadLevel(0);
    setState("loading");
    const steps = [
      { pct: 30, msg: "Mounting HTML5 Canvas viewport..." },
      { pct: 62, msg: "Calibrating bolometer sensors..." },
      { pct: 88, msg: "Pressurizing harpoon cable reel..." },
      { pct: 100, msg: "Ready for dive." }
    ];
    let step = 0;
    const timer = setInterval(() => {
      const s = steps[step++];
      loaderBar.style.width = `${s.pct}%`;
      loaderStatus.textContent = s.msg;
      if (step >= steps.length) {
        clearInterval(timer);
        setTimeout(() => setState("title"), 250);
      }
    }, 240);
    requestAnimationFrame(loop);
  }

  initGame();
})();
