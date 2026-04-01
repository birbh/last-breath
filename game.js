    "use strict";

    // DOM hooks stay together so gameplay code below stays focused on state/physics.
    const canvas = document.getElementById("game-canvas");
    const ctx = canvas.getContext("2d");
    const oxygen_fill = document.getElementById("oxygen-fill");
    const score_text = document.getElementById("score-text");
    const high_score_text = document.getElementById("high-score-text");
    const timer_text = document.getElementById("timer-text");
    const mode_toggle_btn = document.getElementById("mode-toggle-btn");
    const daily_toggle_btn = document.getElementById("daily-toggle-btn");
    const status_el = document.getElementById("status-box");
    const run_summary_box = document.getElementById("run-summary-box");
    const intro_overlay = document.getElementById("intro-overlay");
    const intro_particles = document.getElementById("intro-particles");
    const intro_text = document.getElementById("intro-text");
    const start_btn = document.getElementById("start-btn");
    const stars_far = document.getElementById("stars-far");
    const stars_mid = document.getElementById("stars-mid");
    const stars_near = document.getElementById("stars-near");
    const meteor_layer = document.getElementById("meteor-layer");
    const end_overlay = document.getElementById("end-overlay");
    const end_time = document.getElementById("end-time");
    const end_score = document.getElementById("end-score");
    const end_oxygen = document.getElementById("end-oxygen");
    const end_items = document.getElementById("end-items");
    const end_checkpoints = document.getElementById("end-checkpoints");
    const end_best_score = document.getElementById("end-best-score");
    const end_best_time = document.getElementById("end-best-time");
    const restart_btn = document.getElementById("restart-btn");
    const depth_tracker = document.getElementById("depth-tracker");
    const depth_progress = document.getElementById("depth-progress");
    const depth_player_marker = document.getElementById("depth-player-marker");
    const depth_checkpoint_markers = document.getElementById("depth-checkpoint-markers");
    const touch_controls = document.getElementById("touch-controls");
    const touch_left = document.getElementById("touch-left");
    const touch_right = document.getElementById("touch-right");
    const touch_jump = document.getElementById("touch-jump");
    const touch_aux = document.getElementById("touch-aux");
    const touch_pause = document.getElementById("touch-pause");
    const touch_restart = document.getElementById("touch-restart");
    const mobile_tip = document.querySelector(".mobile-tip");

    const is_touch_device = window.matchMedia("(pointer: coarse)").matches;

    function resize_canvas() {
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const viewport_width = Math.floor(window.visualViewport ? window.visualViewport.width : window.innerWidth);
      const viewport_height = Math.floor(window.visualViewport ? window.visualViewport.height : window.innerHeight);
      canvas.width = Math.floor(viewport_width * dpr);
      canvas.height = Math.floor(viewport_height * dpr);
      canvas.style.width = `${viewport_width}px`;
      canvas.style.height = `${viewport_height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    window.addEventListener("resize", resize_canvas);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", resize_canvas);
      window.visualViewport.addEventListener("scroll", resize_canvas);
    }
    resize_canvas();

    const keys = new Set();
    const virtual_keys = new Set();
    const move_keys = new Set(["arrowleft", "a", "arrowright", "d"]);
    const jump_keys = new Set(["arrowup", "w", " ", "space"]);
    let intro_sequence_active = false;
    let intro_skip_requested = false;
    let game_paused = false;
    let challenge_mode = false;
    let daily_variant_enabled = false;

    const mode_settings = {
      normal: { oxygen_drain: 7.5, collectible_score: 1 },
      challenge: { oxygen_drain: 11.5, collectible_score: 2 },
    };

    window.addEventListener("keydown", (event) => {
      const key = event.key.toLowerCase();
      if (move_keys.has(key) || jump_keys.has(key) || key === "arrowdown" || key === "s") {
        event.preventDefault();
      }

      if ((key === " " || key === "space" || key === "spacebar") && intro_sequence_active && !game_started) {
        intro_skip_requested = true;
      }

      if (key === "p" && game_started && !player.won) {
        game_paused = !game_paused;
        show_status(game_paused ? "Paused" : "Resumed", 0.9);
      }

      if (key === "r" && game_started) {
        reset_game_state();
      }

      if (key === "m") {
        toggle_challenge_mode();
      }

      if (key === "y") {
        toggle_daily_variant();
      }

      keys.add(key);
      if (!audio.unlocked) {
        audio.unlock();
      }
    }, { passive: false });

    window.addEventListener("keyup", (event) => {
      keys.delete(event.key.toLowerCase());
    });

    function is_down(...possible) {
      return possible.some((k) => keys.has(k) || virtual_keys.has(k));
    }

    function set_virtual_key(key, active) {
      if (active) {
        virtual_keys.add(key);
      } else {
        virtual_keys.delete(key);
      }
    }

    function bind_touch_button(button, mapped_key) {
      if (!button) return;

      const press = (event) => {
        event.preventDefault();
        set_virtual_key(mapped_key, true);
        button.classList.add("is-pressed");
        if (!audio.unlocked) {
          audio.unlock();
        }
      };

      const release = (event) => {
        if (event) event.preventDefault();
        set_virtual_key(mapped_key, false);
        button.classList.remove("is-pressed");
      };

      button.addEventListener("pointerdown", press, { passive: false });
      button.addEventListener("pointerup", release, { passive: false });
      button.addEventListener("pointercancel", release, { passive: false });
      button.addEventListener("pointerleave", release, { passive: false });
    }

    function bind_touch_action_button(button, action) {
      if (!button) return;

      const press = (event) => {
        event.preventDefault();
        button.classList.add("is-pressed");
        if (!audio.unlocked) {
          audio.unlock();
        }
      };

      const release = (event) => {
        if (event) event.preventDefault();
        button.classList.remove("is-pressed");
      };

      const trigger = (event) => {
        event.preventDefault();
        action();
      };

      button.addEventListener("pointerdown", press, { passive: false });
      button.addEventListener("pointerup", release, { passive: false });
      button.addEventListener("pointercancel", release, { passive: false });
      button.addEventListener("pointerleave", release, { passive: false });
      button.addEventListener("click", trigger);
    }

    const audio = {
      ctx: null,
      unlocked: false,
      unlock() {
        if (this.unlocked) return;
        const audio_context_ref = window.AudioContext || window.webkitAudioContext;
        if (!audio_context_ref) return;
        this.ctx = new audio_context_ref();
        if (this.ctx.state === "suspended") this.ctx.resume();
        this.unlocked = true;
      },
      beep({ freq = 440, type = "sine", duration = 0.12, gain = 0.06, slide = 0 }) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const amp = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (slide !== 0) {
          osc.frequency.linearRampToValueAtTime(freq + slide, now + duration);
        }
        amp.gain.setValueAtTime(0.0001, now);
        amp.gain.exponentialRampToValueAtTime(gain, now + 0.01);
        amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(amp).connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.01);
      },
      jump() {
        this.beep({ freq: 420, type: "triangle", duration: 0.11, gain: 0.07, slide: 120 });
      },
      oxygen() {
        this.beep({ freq: 680, type: "sine", duration: 0.08, gain: 0.05, slide: 220 });
        this.beep({ freq: 840, type: "sine", duration: 0.1, gain: 0.04, slide: 160 });
      },
      hitTrap() {
        this.beep({ freq: 160, type: "sawtooth", duration: 0.15, gain: 0.09, slide: -80 });
      },
      checkpoint() {
        this.beep({ freq: 520, type: "square", duration: 0.09, gain: 0.05, slide: 100 });
        this.beep({ freq: 700, type: "square", duration: 0.1, gain: 0.04, slide: 150 });
      },
      collectible() {
        this.beep({ freq: 900, type: "triangle", duration: 0.06, gain: 0.045, slide: 120 });
      },
      win() {
        this.beep({ freq: 430, type: "triangle", duration: 0.12, gain: 0.05, slide: 120 });
        this.beep({ freq: 560, type: "triangle", duration: 0.12, gain: 0.05, slide: 130 });
        this.beep({ freq: 720, type: "triangle", duration: 0.16, gain: 0.06, slide: 160 });
      }
    };

    const WORLD_WIDTH = 2100;
    const WORLD_HEIGHT = 2900;
    const SURFACE_Y = 280;

    const physics = {
      gravity: 1500,
      run_accel: 2100,
      run_decel: 1800,
      max_speed: 310,
      jump_velocity: 610,
      terminal_velocity: 960,
    };

    const underground_theme = {
      sky_top: "#132034",
      sky_bottom: "#081320",
      deep_top: "#0a1119",
      deep_bottom: "#050910",
      surface_strip: "#2b3825",
      cave_base: "#121923",
      brick_color: "#243240",
      mortar_color: "#18222e",
      debris_color: "#3c4b5f",
      tunnel_glow: "rgba(82, 151, 156, 0.18)",
      side_wall_color: "#070d14",
      cave_rock: "#1b2733",
      ruin_stone: "#33424f",
      glyph_glow: "rgba(122, 251, 214, 0.35)",
      crystal_core: "#7afbd6",
      crystal_edge: "#4e8bd6",
      tile_width: 56,
      tile_height: 24,
    };

    const level = {
      platforms: [
        { x: 40, y: 220, w: 660, h: 26 },
        { x: 760, y: 280, w: 220, h: 22 },
        { x: 1020, y: 350, w: 180, h: 22 },
        { x: 1240, y: 420, w: 240, h: 24 },
        { x: 1510, y: 500, w: 230, h: 22 },
        { x: 1080, y: 620, w: 260, h: 22 },
        { x: 780, y: 710, w: 220, h: 22 },
        { x: 530, y: 810, w: 210, h: 22 },
        { x: 260, y: 920, w: 230, h: 22 },
        { x: 80, y: 1040, w: 250, h: 24 },

        { x: 330, y: 1160, w: 300, h: 22 },
        { x: 700, y: 1260, w: 250, h: 22 },
        { x: 1010, y: 1370, w: 220, h: 22 },
        { x: 1270, y: 1500, w: 250, h: 24 },
        { x: 910, y: 1640, w: 260, h: 22 },
        { x: 600, y: 1770, w: 220, h: 22 },
        { x: 330, y: 1890, w: 220, h: 22 },
        { x: 120, y: 2010, w: 250, h: 22 },

        { x: 390, y: 2130, w: 260, h: 22 },
        { x: 730, y: 2240, w: 270, h: 22 },
        { x: 1080, y: 2350, w: 280, h: 22 },
        { x: 1460, y: 2470, w: 320, h: 24 },
        { x: 1650, y: 2620, w: 380, h: 28 },
      ],
      walls: [
        { x: -20, y: 0, w: 20, h: WORLD_HEIGHT },
        { x: WORLD_WIDTH, y: 0, w: 20, h: WORLD_HEIGHT },
        { x: 1160, y: 740, w: 34, h: 220 },
        { x: 470, y: 1390, w: 34, h: 180 },
        { x: 1420, y: 1820, w: 32, h: 230 },
      ],
      traps: [
        { x: 860, y: 258, w: 90, h: 22, kind: "spike" },
        { x: 565, y: 788, w: 80, h: 22, kind: "spike" },
        { x: 725, y: 1240, w: 70, h: 20, kind: "spike" },
        { x: 1125, y: 1620, w: 80, h: 20, kind: "spike" },
        { x: 548, y: 2110, w: 85, h: 20, kind: "spike" },
      ],
      moving_traps: [
        { x: 1330, y: 580, w: 48, h: 16, minX: 1160, maxX: 1520, speed: 120, dir: 1 },
        { x: 980, y: 1718, w: 50, h: 16, minX: 910, maxX: 1125, speed: 150, dir: -1 },
        { x: 1500, y: 2448, w: 54, h: 16, minX: 1460, maxX: 1730, speed: 170, dir: 1 },
      ],
      oxygen_pills: [
        { x: 1120, y: 608, r: 10, amount: 16, collected: false },
        { x: 104, y: 1028, r: 10, amount: 16, collected: false },
        { x: 1302, y: 1488, r: 10, amount: 16, collected: false },
        { x: 144, y: 1998, r: 10, amount: 16, collected: false },
        { x: 1504, y: 2458, r: 10, amount: 16, collected: false },
        { x: 952, y: 2230, r: 10, amount: 16, collected: false },
        { x: 980, y: 338, r: 10, amount: 16, collected: false },
        { x: 1588, y: 488, r: 10, amount: 16, collected: false },
        { x: 560, y: 1148, r: 10, amount: 16, collected: false },
        { x: 1020, y: 1358, r: 10, amount: 16, collected: false },
        { x: 620, y: 1758, r: 10, amount: 16, collected: false },
        { x: 760, y: 2230, r: 10, amount: 16, collected: false },
      ],
      boosts: [
        { x: 835, y: 690, w: 54, h: 20, type: "jump" },
        { x: 1020, y: 2328, w: 54, h: 20, type: "speed" },
      ],
      collectibles: [
        { x: 810, y: 250, r: 8, got: false },
        { x: 1180, y: 320, r: 8, got: false },
        { x: 1580, y: 470, r: 8, got: false },
        { x: 310, y: 890, r: 8, got: false },
        { x: 1080, y: 1340, r: 8, got: false },
        { x: 930, y: 1610, r: 8, got: false },
        { x: 160, y: 1980, r: 8, got: false },
        { x: 780, y: 2210, r: 8, got: false },
        { x: 1120, y: 2320, r: 8, got: false },
        { x: 1700, y: 2590, r: 8, got: false },
      ],
      checkpoints: [
        { x: 130, y: 178, w: 18, h: 42, id: 0, active: true },
        { x: 350, y: 1118, w: 18, h: 42, id: 1, active: false },
        { x: 930, y: 1598, w: 18, h: 42, id: 2, active: false },
        { x: 420, y: 2088, w: 18, h: 42, id: 3, active: false },
      ],
      goal: { x: 1760, y: 2560, w: 110, h: 60 },
    };

    const goal_depth_span = Math.max(1, level.goal.y - SURFACE_Y);

    const player = {
      x: 100,
      y: 160,
      w: 28,
      h: 40,
      vx: 0,
      vy: 0,
      on_ground: false,
      speed_boost_timer: 0,
      jump_grace_timer: 0,
      dead_timer: 0,
      oxygen: 100,
      max_oxygen: 100,
      checkpoint_id: 0,
      score: 0,
      won: false,
    };

    const initial_player_state = {
      x: 100,
      y: 160,
      vx: 0,
      vy: 0,
      on_ground: false,
      speed_boost_timer: 0,
      jump_grace_timer: 0,
      dead_timer: 0,
      oxygen: 100,
      max_oxygen: 100,
      checkpoint_id: 0,
      score: 0,
      won: false,
    };

    const initial_level_state = {
      moving_traps: level.moving_traps.map((trap) => ({ x: trap.x, dir: trap.dir, speed: trap.speed })),
      oxygen_pills: level.oxygen_pills.map((pill) => ({ x: pill.x, y: pill.y, amount: pill.amount, collected: pill.collected })),
      collectibles: level.collectibles.map((item) => ({ x: item.x, y: item.y, got: item.got })),
      checkpoints_active: level.checkpoints.map((cp) => cp.active),
    };

    function hash_string(value) {
      let hash = 2166136261;
      for (let i = 0; i < value.length; i += 1) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return hash >>> 0;
    }

    function mulberry32(seed) {
      let t = seed >>> 0;
      return () => {
        t += 0x6D2B79F5;
        let x = Math.imul(t ^ (t >>> 15), 1 | t);
        x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
      };
    }

    function shuffled_indices(length, rng) {
      const values = Array.from({ length }, (_, index) => index);
      for (let i = length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [values[i], values[j]] = [values[j], values[i]];
      }
      return values;
    }

    function daily_seed_key() {
      const now = new Date();
      const year = now.getUTCFullYear();
      const month = String(now.getUTCMonth() + 1).padStart(2, "0");
      const day = String(now.getUTCDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    }

    const camera = { x: 0, y: 0 };
    let elapsed_seconds = 0;
    let run_max_depth_ratio = 0;

    // mode: "vector" builds SVG from palette, "image" uses imageUrl
    const player_visual = {
      mode: "image",
      image_url: "asset/astronau.png",
      draw_offset_x: -8,
      draw_offset_y: -6,
      draw_extra_width: 16,
      draw_extra_height: 12,
      palette: {
        suit: "#d8e6ff",
        chest: "#f7fbff",
        helmet: "#b8cdf4",
        helmet_stroke: "#89a6d8",
        visor: "#4cb4ff",
        limb: "#9aa8bf",
        boot: "#7887a1",
        detail: "#7cbcff",
      },
    };

    function build_astronaut_svg(palette) {
      return `
      <svg xmlns='http://www.w3.org/2000/svg' width='64' height='88' viewBox='0 0 64 88'>
        <rect x='19' y='26' width='26' height='43' rx='9' fill='${palette.suit}'/>
        <rect x='23' y='30' width='18' height='25' rx='5' fill='${palette.chest}'/>
        <rect x='18' y='8' width='28' height='25' rx='12' fill='${palette.helmet}' stroke='${palette.helmet_stroke}' stroke-width='2'/>
        <rect x='22' y='13' width='20' height='12' rx='6' fill='${palette.visor}'/>
        <rect x='15' y='37' width='5' height='21' rx='2' fill='${palette.limb}'/>
        <rect x='44' y='37' width='5' height='21' rx='2' fill='${palette.limb}'/>
        <rect x='26' y='66' width='6' height='15' rx='2' fill='${palette.limb}'/>
        <rect x='33' y='66' width='6' height='15' rx='2' fill='${palette.limb}'/>
        <rect x='22' y='78' width='11' height='7' rx='2' fill='${palette.boot}'/>
        <rect x='32' y='78' width='11' height='7' rx='2' fill='${palette.boot}'/>
        <circle cx='31' cy='43' r='2.6' fill='${palette.detail}'/>
      </svg>
      `;
    }

    const astronaut_image = new Image();
    let astronaut_image_ready = false;
    astronaut_image.addEventListener("load", () => {
      astronaut_image_ready = true;
    });

    function apply_player_visual() {
      astronaut_image_ready = false;
      if (player_visual.mode === "image" && player_visual.image_url.trim()) {
        astronaut_image.src = player_visual.image_url;
        return;
      }
      astronaut_image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(build_astronaut_svg(player_visual.palette));
    }

    window.set_astronaut_design = function set_astronaut_design(overrides = {}) {
      if (overrides.palette) {
        Object.assign(player_visual.palette, overrides.palette);
      }
      const directOverrides = { ...overrides };
      delete directOverrides.palette;
      Object.assign(player_visual, directOverrides);
      apply_player_visual();
    };

    apply_player_visual();

    const underground_layer = document.createElement("canvas");
    underground_layer.width = WORLD_WIDTH;
    underground_layer.height = WORLD_HEIGHT;
    const underground_ctx = underground_layer.getContext("2d");

    function seeded_random(seed) {
      const value = Math.sin(seed * 12.9898) * 43758.5453;
      return value - Math.floor(value);
    }

    function build_underground_layer() {
      underground_ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

      underground_ctx.fillStyle = underground_theme.cave_base;
      underground_ctx.fillRect(0, SURFACE_Y + 22, WORLD_WIDTH, WORLD_HEIGHT - (SURFACE_Y + 22));

      underground_ctx.fillStyle = underground_theme.cave_rock;
      for (let i = 0; i < 260; i += 1) {
        const rx = Math.floor(seeded_random(i + 401) * WORLD_WIDTH);
        const ry = Math.floor(SURFACE_Y + 20 + seeded_random(i + 517) * (WORLD_HEIGHT - SURFACE_Y - 20));
        const rw = 24 + Math.floor(seeded_random(i + 619) * 68);
        const rh = 14 + Math.floor(seeded_random(i + 733) * 40);
        underground_ctx.globalAlpha = 0.12 + seeded_random(i + 811) * 0.12;
        underground_ctx.fillRect(rx, ry, rw, rh);
      }
      underground_ctx.globalAlpha = 1;

      const tileW = underground_theme.tile_width;
      const tileH = underground_theme.tile_height;
      for (let rowY = SURFACE_Y + 24, row = 0; rowY < WORLD_HEIGHT; rowY += tileH, row += 1) {
        const offset = row % 2 === 0 ? 0 : tileW * 0.5;
        for (let x = -offset; x < WORLD_WIDTH; x += tileW) {
          underground_ctx.fillStyle = underground_theme.brick_color;
          underground_ctx.fillRect(x + 1, rowY + 1, tileW - 2, tileH - 2);
          underground_ctx.fillStyle = "rgba(255,255,255,0.04)";
          underground_ctx.fillRect(x + 2, rowY + 2, tileW - 6, 3);
        }
      }

      underground_ctx.strokeStyle = underground_theme.mortar_color;
      underground_ctx.lineWidth = 1;
      for (let y = SURFACE_Y + 24; y < WORLD_HEIGHT; y += tileH) {
        underground_ctx.beginPath();
        underground_ctx.moveTo(0, y);
        underground_ctx.lineTo(WORLD_WIDTH, y);
        underground_ctx.stroke();
      }

      for (let i = 0; i < 1300; i += 1) {
        const x = Math.floor(seeded_random(i + 1) * WORLD_WIDTH);
        const y = Math.floor(SURFACE_Y + 24 + seeded_random(i + 77) * (WORLD_HEIGHT - SURFACE_Y - 24));
        const size = 1 + Math.floor(seeded_random(i + 199) * 3);
        underground_ctx.fillStyle = underground_theme.debris_color;
        underground_ctx.fillRect(x, y, size, size);
      }

      underground_ctx.fillStyle = "rgba(20, 28, 37, 0.95)";
      for (let i = 0; i < 64; i += 1) {
        const x = Math.floor(seeded_random(i + 1601) * WORLD_WIDTH);
        const h = 18 + Math.floor(seeded_random(i + 1711) * 62);
        const w = 12 + Math.floor(seeded_random(i + 1823) * 22);
        const y = SURFACE_Y + 18 + Math.floor(seeded_random(i + 1931) * 30);
        underground_ctx.beginPath();
        underground_ctx.moveTo(x, y);
        underground_ctx.lineTo(x + w * 0.5, y + h);
        underground_ctx.lineTo(x + w, y);
        underground_ctx.closePath();
        underground_ctx.fill();
      }

      underground_ctx.fillStyle = "rgba(18, 25, 34, 0.9)";
      for (let i = 0; i < 56; i += 1) {
        const x = Math.floor(seeded_random(i + 2027) * WORLD_WIDTH);
        const h = 20 + Math.floor(seeded_random(i + 2137) * 64);
        const w = 14 + Math.floor(seeded_random(i + 2243) * 24);
        const y = WORLD_HEIGHT - 8 - Math.floor(seeded_random(i + 2339) * 120);
        underground_ctx.beginPath();
        underground_ctx.moveTo(x, y);
        underground_ctx.lineTo(x + w * 0.5, y - h);
        underground_ctx.lineTo(x + w, y);
        underground_ctx.closePath();
        underground_ctx.fill();
      }

      underground_ctx.fillStyle = underground_theme.side_wall_color;
      underground_ctx.fillRect(0, SURFACE_Y + 22, 78, WORLD_HEIGHT - (SURFACE_Y + 22));
      underground_ctx.fillRect(WORLD_WIDTH - 78, SURFACE_Y + 22, 78, WORLD_HEIGHT - (SURFACE_Y + 22));

      underground_ctx.fillStyle = underground_theme.ruin_stone;
      for (let i = 0; i < 12; i += 1) {
        const x = 120 + i * 165 + Math.floor(seeded_random(i + 2441) * 55);
        const y = 430 + i * 190;
        const h = 70 + Math.floor(seeded_random(i + 2557) * 90);
        underground_ctx.fillRect(x, y, 18, h);
        underground_ctx.fillRect(x + 42, y + 8, 16, h - 8);
        underground_ctx.fillRect(x - 6, y - 8, 70, 10);
      }

      underground_ctx.strokeStyle = underground_theme.glyph_glow;
      underground_ctx.lineWidth = 2;
      for (let i = 0; i < level.platforms.length; i += 1) {
        const p = level.platforms[i];
        const gx = p.x + 14;
        const gy = p.y - 12;
        const span = Math.min(80, Math.max(28, p.w * 0.26));
        underground_ctx.beginPath();
        underground_ctx.moveTo(gx, gy);
        underground_ctx.lineTo(gx + span * 0.3, gy - 6);
        underground_ctx.lineTo(gx + span * 0.6, gy);
        underground_ctx.lineTo(gx + span * 0.9, gy - 6);
        underground_ctx.stroke();
      }

      for (let i = 0; i < 44; i += 1) {
        const x = Math.floor(90 + seeded_random(i + 2663) * (WORLD_WIDTH - 180));
        const y = Math.floor(SURFACE_Y + 120 + seeded_random(i + 2789) * (WORLD_HEIGHT - SURFACE_Y - 180));
        const size = 8 + Math.floor(seeded_random(i + 2887) * 18);
        underground_ctx.fillStyle = underground_theme.crystal_edge;
        underground_ctx.beginPath();
        underground_ctx.moveTo(x, y + size);
        underground_ctx.lineTo(x + size * 0.45, y - size * 0.2);
        underground_ctx.lineTo(x + size * 0.9, y + size);
        underground_ctx.closePath();
        underground_ctx.fill();

        underground_ctx.fillStyle = underground_theme.crystal_core;
        underground_ctx.globalAlpha = 0.6;
        underground_ctx.beginPath();
        underground_ctx.moveTo(x + size * 0.22, y + size * 0.72);
        underground_ctx.lineTo(x + size * 0.45, y + size * 0.05);
        underground_ctx.lineTo(x + size * 0.68, y + size * 0.72);
        underground_ctx.closePath();
        underground_ctx.fill();
        underground_ctx.globalAlpha = 1;
      }

      underground_ctx.fillStyle = underground_theme.tunnel_glow;
      for (const platform of level.platforms) {
        const pad_x = 26;
        const pad_y = 20;
        underground_ctx.fillRect(platform.x - pad_x, platform.y - pad_y, platform.w + pad_x * 2, platform.h + pad_y * 2);
      }
    }

    build_underground_layer();

    function format_timer(totalSeconds) {
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = Math.floor(totalSeconds % 60);
      return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }

    function format_depth_meters(depth_ratio) {
      const meters = Math.round(depth_ratio * goal_depth_span / 10);
      return `${Math.max(0, meters)}m`;
    }

    function active_mode() {
      return challenge_mode ? mode_settings.challenge : mode_settings.normal;
    }

    function refresh_mode_button() {
      if (!mode_toggle_btn) return;
      mode_toggle_btn.textContent = challenge_mode ? "Mode: Challenge" : "Mode: Normal";
      mode_toggle_btn.classList.toggle("is-challenge", challenge_mode);
    }

    function refresh_daily_button() {
      if (!daily_toggle_btn) return;
      daily_toggle_btn.textContent = daily_variant_enabled ? "Daily: On" : "Daily: Off";
      daily_toggle_btn.classList.toggle("is-daily", daily_variant_enabled);
    }

    function toggle_challenge_mode() {
      challenge_mode = !challenge_mode;
      refresh_mode_button();
      show_status(challenge_mode ? "Challenge mode enabled" : "Normal mode enabled", 1.2);
    }

    function apply_daily_variant_layout() {
      if (!daily_variant_enabled) return;

      const day_key = daily_seed_key();
      const rng = mulberry32(hash_string(day_key));

      const pill_shuffle = shuffled_indices(initial_level_state.oxygen_pills.length, rng);
      level.oxygen_pills.forEach((pill, index) => {
        const source = initial_level_state.oxygen_pills[pill_shuffle[index]];
        pill.x = source.x;
        pill.y = source.y;
        pill.amount = Math.max(10, source.amount + (Math.floor(rng() * 3) - 1) * 2);
      });

      const collectible_shuffle = shuffled_indices(initial_level_state.collectibles.length, rng);
      level.collectibles.forEach((item, index) => {
        const source = initial_level_state.collectibles[collectible_shuffle[index]];
        item.x = source.x;
        item.y = source.y;
      });

      level.moving_traps.forEach((trap, index) => {
        const base = initial_level_state.moving_traps[index];
        const speed_scale = 0.9 + rng() * 0.5;
        trap.speed = Math.round(base.speed * speed_scale);
      });
    }

    function toggle_daily_variant() {
      daily_variant_enabled = !daily_variant_enabled;
      refresh_daily_button();
      reset_game_state();
      const mode_name = daily_variant_enabled ? `Daily variant enabled (${daily_seed_key()})` : "Daily variant disabled";
      show_status(mode_name, 1.6);
    }

    function to_depth_ratio(world_y) {
      const raw = (world_y - SURFACE_Y) / goal_depth_span;
      return Math.max(0, Math.min(1, raw));
    }

    function build_depth_tracker_markers() {
      if (!depth_checkpoint_markers) return;
      depth_checkpoint_markers.innerHTML = "";
      for (const cp of level.checkpoints) {
        if (cp.id === 0) continue;
        const marker = document.createElement("span");
        marker.className = "depth-checkpoint-marker";
        marker.dataset.checkpointId = String(cp.id);
        marker.style.top = `${to_depth_ratio(cp.y) * 100}%`;
        depth_checkpoint_markers.appendChild(marker);
      }
    }

    function update_depth_tracker() {
      if (!depth_tracker || !depth_progress || !depth_player_marker) return;
      const depth_ratio = to_depth_ratio(player.y + player.h * 0.5);
      const percent = depth_ratio * 100;
      depth_progress.style.height = `${percent}%`;
      depth_player_marker.style.top = `${percent}%`;

      if (!depth_checkpoint_markers) return;
      depth_checkpoint_markers.querySelectorAll(".depth-checkpoint-marker").forEach((marker) => {
        const cp_id = Number(marker.dataset.checkpointId || "-1");
        marker.classList.toggle("active", cp_id <= player.checkpoint_id);
      });
    }

    let run_summary_timer = 0;
    function show_run_summary(cause) {
      if (!run_summary_box) return;
      const msg = `Run Report: ${cause} • Time ${format_timer(elapsed_seconds)} • Max Depth ${Math.round(run_max_depth_ratio * 100)}% (${format_depth_meters(run_max_depth_ratio)})`;
      run_summary_box.textContent = msg;
      run_summary_box.classList.add("show");
      run_summary_timer = 2.6;
    }

    const BEST_RUN_STORAGE_KEY = "last_breath_best_run_v1";

    function load_best_run() {
      try {
        const raw = window.localStorage.getItem(BEST_RUN_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        const score = Number(parsed.score);
        const time = Number(parsed.time);
        if (!Number.isFinite(score) || !Number.isFinite(time)) return null;
        return {
          score: Math.max(0, Math.floor(score)),
          time: Math.max(0, time),
        };
      } catch {
        return null;
      }
    }

    function save_best_run(best_run) {
      try {
        window.localStorage.setItem(BEST_RUN_STORAGE_KEY, JSON.stringify(best_run));
      } catch {
        // Ignore storage quota and private mode failures.
      }
    }

    function is_better_run(candidate, current_best) {
      if (!current_best) return true;
      if (candidate.score > current_best.score) return true;
      if (candidate.score < current_best.score) return false;
      return candidate.time < current_best.time;
    }

    let best_run = load_best_run();

    function render_high_score_hud() {
      if (!high_score_text) return;
      const bestScore = best_run ? best_run.score : 0;
      const shown = Math.max(bestScore, player.score);
      high_score_text.textContent = `Highest: ${shown}`;
    }

    function get_checkpoint_by_id(id) {
      return level.checkpoints.find((cp) => cp.id === id) || level.checkpoints[0];
    }

    function set_checkpoint(id) {
      player.checkpoint_id = id;
      level.checkpoints.forEach((cp) => {
        cp.active = cp.id <= id;
      });
      show_status("Checkpoint reached");
      audio.checkpoint();
    }

    function is_spawn_rect_safe(rect) {
      for (const trap of level.traps) {
        if (rects_overlap(rect, trap)) return false;
      }

      for (const trap of level.moving_traps) {
        if (rects_overlap(rect, trap)) return false;
      }

      for (const block of solid_blocks()) {
        if (rects_overlap(rect, block)) return false;
      }

      return true;
    }

    function is_spawn_lane_safe(x, y) {
      const body = { x, y, w: player.w, h: player.h };
      if (!is_spawn_rect_safe(body)) return false;

      // Reject lanes that are clear at spawn time but immediately fall through hazards.
      const fallProbe = { x, y: y + player.h, w: player.w, h: 74 };
      for (const trap of level.traps) {
        if (rects_overlap(fallProbe, trap)) return false;
      }
      for (const trap of level.moving_traps) {
        if (rects_overlap(fallProbe, trap)) return false;
      }

      return true;
    }

    function find_safe_checkpoint_spawn(cp) {
      const spawnY = cp.y - player.h;
      const baseX = cp.x + 24;
      const offsets = [0, 56, -56, 112, -112, 168, -168, 224, -224, 280, -280];

      for (const offset of offsets) {
        const candidateX = Math.max(0, Math.min(WORLD_WIDTH - player.w, baseX + offset));
        if (is_spawn_lane_safe(candidateX, spawnY)) {
          return { x: candidateX, y: spawnY };
        }
      }

      return { x: Math.max(0, Math.min(WORLD_WIDTH - player.w, baseX)), y: spawnY };
    }

    function place_player_at_checkpoint(refill_to_max = false) {
      const cp = get_checkpoint_by_id(player.checkpoint_id);
      const safe_spawn = find_safe_checkpoint_spawn(cp);
      player.x = safe_spawn.x;
      player.y = safe_spawn.y;
      player.vx = 0;
      player.vy = 0;
      player.on_ground = false;
      player.speed_boost_timer = 0;
      player.jump_grace_timer = 0;
      if (refill_to_max) {
        player.oxygen = player.max_oxygen;
      }
    }

    function respawn(reason, refill_to_max = false, cause = "") {
      place_player_at_checkpoint(refill_to_max);
      player.dead_timer = 0.55;
      player.oxygen = refill_to_max ? player.max_oxygen : Math.max(55, player.oxygen);
      show_status(reason);
      if (cause) {
        show_run_summary(cause);
      }
    }

    function reset_level_progress() {
      level.moving_traps.forEach((trap, index) => {
        trap.x = initial_level_state.moving_traps[index].x;
        trap.dir = initial_level_state.moving_traps[index].dir;
        trap.speed = initial_level_state.moving_traps[index].speed;
      });
      level.oxygen_pills.forEach((pill, index) => {
        pill.collected = initial_level_state.oxygen_pills[index].collected;
        pill.x = initial_level_state.oxygen_pills[index].x;
        pill.y = initial_level_state.oxygen_pills[index].y;
        pill.amount = initial_level_state.oxygen_pills[index].amount;
      });
      level.collectibles.forEach((item, index) => {
        item.got = initial_level_state.collectibles[index].got;
        item.x = initial_level_state.collectibles[index].x;
        item.y = initial_level_state.collectibles[index].y;
      });
      level.checkpoints.forEach((cp, index) => {
        cp.active = initial_level_state.checkpoints_active[index];
      });

      apply_daily_variant_layout();
    }

    function reset_game_state() {
      reset_level_progress();
      Object.assign(player, initial_player_state);
      game_paused = false;
      elapsed_seconds = 0;
      camera.x = 0;
      camera.y = 0;
      end_panel_shown = false;
      end_overlay.classList.remove("show");
      status_timer = 0;
      status_el.classList.remove("show");
      run_summary_timer = 0;
      if (run_summary_box) run_summary_box.classList.remove("show");
      keys.clear();
      virtual_keys.clear();
      if (touch_controls) {
        touch_controls.querySelectorAll(".touch-btn").forEach((button) => button.classList.remove("is-pressed"));
      }
      if (touch_aux) {
        touch_aux.querySelectorAll(".touch-mini-btn").forEach((button) => button.classList.remove("is-pressed"));
      }

      place_player_at_checkpoint(true);
      player.dead_timer = 0;
      run_max_depth_ratio = to_depth_ratio(player.y + player.h * 0.5);
      update_depth_tracker();
      show_status("Mission restarted", 1.15);
    }

    function rects_overlap(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    function circle_rect_overlap(circle, rect) {
      const nearestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.w));
      const nearestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.h));
      const dx = circle.x - nearestX;
      const dy = circle.y - nearestY;
      return dx * dx + dy * dy <= circle.r * circle.r;
    }

    function solid_blocks() {
      return [...level.platforms, ...level.walls];
    }

    let status_timer = 0;
    function show_status(text, duration = 1.35) {
      status_el.textContent = text;
      status_el.classList.add("show");
      status_timer = duration;
    }

    function update_mobile_orientation_hint() {
      if (!is_touch_device || !mobile_tip || game_started) return;
      const is_portrait = window.innerHeight >= window.innerWidth;
      mobile_tip.textContent = is_portrait
        ? "Tip: rotate to landscape for wider view and easier controls."
        : "Mobile: use LEFT/RIGHT to move, JUMP to leap, PAUSE to freeze, and RESTART to reset.";
    }

    let last_time = performance.now();
    let game_started = false;
    let end_panel_shown = false;
    let animation_started = false;

    function sleep_interruptible(ms) {
      return new Promise((resolve) => {
        const started_at = performance.now();
        function step() {
          if (intro_skip_requested || game_started) {
            resolve();
            return;
          }
          if (performance.now() - started_at >= ms) {
            resolve();
            return;
          }
          requestAnimationFrame(step);
        }
        step();
      });
    }

    // Intro fog is DOM-driven so CSS handles animation cheaply.
    function create_toxic_particles() {
      intro_particles.innerHTML = "";
      const count = 70;
      for (let i = 0; i < count; i += 1) {
        const particle = document.createElement("span");
        particle.className = "intro-particle";
        const size = 4 + Math.random() * 15;
        particle.style.width = `${size}px`;
        particle.style.height = `${size}px`;
        particle.style.left = `${Math.random() * 100}%`;
        particle.style.animationDuration = `${5.8 + Math.random() * 8.2}s`;
        particle.style.animationDelay = `${Math.random() * 7}s`;
        particle.style.setProperty("--driftX", `${-40 + Math.random() * 80}px`);
        intro_particles.appendChild(particle);
      }
    }

    // Star/meteor DOM layers are built once at startup.
    function create_space_depth_scene() {
      const make_stars = (target, count, class_name, min_size, max_size, twinkle_min, twinkle_max) => {
        target.innerHTML = "";
        for (let i = 0; i < count; i += 1) {
          const star = document.createElement("span");
          star.className = `space-star ${class_name}`;
          const size = min_size + Math.random() * (max_size - min_size);
          star.style.width = `${size}px`;
          star.style.height = `${size}px`;
          star.style.left = `${Math.random() * 100}%`;
          star.style.top = `${Math.random() * 100}%`;
          star.style.setProperty("--twinkle", `${twinkle_min + Math.random() * (twinkle_max - twinkle_min)}s`);
          target.appendChild(star);
        }
      };

      make_stars(stars_far, 110, "far", 1, 2.2, 2.6, 5.4);
      make_stars(stars_mid, 70, "mid", 1.2, 2.8, 2.2, 4.6);
      make_stars(stars_near, 40, "near", 1.8, 3.4, 1.8, 3.6);

      meteor_layer.innerHTML = "";
      for (let i = 0; i < 14; i += 1) {
        const meteor = document.createElement("span");
        meteor.className = "meteor";
        meteor.style.left = `${4 + Math.random() * 86}%`;
        meteor.style.top = `${Math.random() * 34}%`;
        meteor.style.animationDuration = `${2.2 + Math.random() * 2.7}s`;
        meteor.style.animationDelay = `${Math.random() * 6.4}s`;
        meteor.style.setProperty("--mx", `${340 + Math.random() * 380}px`);
        meteor.style.setProperty("--my", `${190 + Math.random() * 250}px`);
        meteor_layer.appendChild(meteor);
      }
    }

    async function present_slide(text, { typewriter = false, hold = 2000, mysterious = false } = {}) {
      if (intro_skip_requested) return;
      intro_text.classList.remove("show");
      intro_text.classList.toggle("omen", mysterious);
      await sleep_interruptible(260);
      if (intro_skip_requested) return;
      intro_text.textContent = "";
      intro_text.classList.add("show");

      if (typewriter) {
        for (let i = 0; i < text.length; i += 1) {
          if (intro_skip_requested) return;
          intro_text.textContent += text[i];
          await sleep_interruptible(30);
        }
      } else {
        intro_text.textContent = text;
      }

      await sleep_interruptible(hold);
      if (intro_skip_requested) return;
      intro_text.classList.remove("show");
      await sleep_interruptible(450);
    }

    async function run_story_sequence() {
      await present_slide(
        "Your spacecraft has crashed on a mysterious planet.\nThe catch is; the atmosphere is poisonous. You have limited oxygen supply",
        { typewriter: true, hold: 1700 }
      );

      await present_slide(
        "reach the civilization underground to be safe and LIVE...",
        { hold: 2600 }
      );

      await present_slide(
        "ELSE;\nYOUR LAST BREATH",
        { hold: 2200, mysterious: true }
      );
    }

    function start_gameplay_now() {
      if (game_started) return;
      intro_sequence_active = false;
      intro_skip_requested = false;
      game_started = true;
      game_paused = false;
      intro_overlay.classList.add("is-gone");
      end_panel_shown = false;
      end_overlay.classList.remove("show");
      reset_game_state();
      show_status("Find a way beneath the surface...", 1.3);
      last_time = performance.now();
      if (!animation_started) {
        animation_started = true;
        requestAnimationFrame(frame);
      }
    }

    async function begin_intro_flow() {
      start_btn.disabled = true;
      start_btn.style.display = "none";
      intro_sequence_active = true;
      intro_skip_requested = false;
      audio.unlock();
      await run_story_sequence();
      start_gameplay_now();
    }

    create_toxic_particles();
    create_space_depth_scene();
    build_depth_tracker_markers();
    update_mobile_orientation_hint();
    refresh_mode_button();
    refresh_daily_button();
    render_high_score_hud();
    bind_touch_button(touch_left, "arrowleft");
    bind_touch_button(touch_right, "arrowright");
    bind_touch_button(touch_jump, "arrowup");
    bind_touch_action_button(touch_pause, () => {
      if (!game_started || player.won) return;
      game_paused = !game_paused;
      show_status(game_paused ? "Paused" : "Resumed", 0.9);
    });
    bind_touch_action_button(touch_restart, () => {
      if (!game_started) return;
      reset_game_state();
    });
    if (mode_toggle_btn) {
      mode_toggle_btn.addEventListener("click", () => {
        toggle_challenge_mode();
      });
    }
    if (daily_toggle_btn) {
      daily_toggle_btn.addEventListener("click", () => {
        toggle_daily_variant();
      });
    }
    start_btn.addEventListener("click", begin_intro_flow);
    restart_btn.addEventListener("click", () => {
      reset_game_state();
    });
    window.addEventListener("orientationchange", update_mobile_orientation_hint);
    window.addEventListener("resize", update_mobile_orientation_hint);

    function show_end_interface() {
      if (end_panel_shown) return;
      end_panel_shown = true;

      const collected_count = level.collectibles.filter((item) => item.got).length;
      const checkpoint_count = player.checkpoint_id + 1;

      end_time.textContent = format_timer(elapsed_seconds);
      end_score.textContent = String(player.score);
      end_oxygen.textContent = `${Math.round(player.oxygen)}%`;
      end_items.textContent = `${collected_count}/${level.collectibles.length}`;
      end_checkpoints.textContent = `${checkpoint_count}/${level.checkpoints.length}`;

      const current_run = { score: player.score, time: elapsed_seconds };
      if (is_better_run(current_run, best_run)) {
        best_run = current_run;
        save_best_run(best_run);
        show_status("New best run!", 2.2);
      }

      const shown_best = best_run || current_run;
      end_best_score.textContent = String(shown_best.score);
      end_best_time.textContent = format_timer(shown_best.time);
      render_high_score_hud();

      end_overlay.classList.add("show");
    }

    function update(dt) {
      if (game_paused) {
        status_timer = Math.max(0, status_timer - dt);
        if (status_timer === 0) status_el.classList.remove("show");
        run_summary_timer = Math.max(0, run_summary_timer - dt);
        if (run_summary_timer === 0 && run_summary_box) run_summary_box.classList.remove("show");
        update_depth_tracker();
        return;
      }

      if (!player.won) {
        elapsed_seconds += dt;
        run_max_depth_ratio = Math.max(run_max_depth_ratio, to_depth_ratio(player.y + player.h * 0.5));
      }

      if (player.won) {
        show_end_interface();
        status_timer = Math.max(0, status_timer - dt);
        if (status_timer === 0) status_el.classList.remove("show");
        run_summary_timer = Math.max(0, run_summary_timer - dt);
        if (run_summary_timer === 0 && run_summary_box) run_summary_box.classList.remove("show");
        timer_text.textContent = `Time: ${format_timer(elapsed_seconds)}`;
        update_depth_tracker();
        update_camera(dt);
        return;
      }

      for (const trap of level.moving_traps) {
        trap.x += trap.speed * trap.dir * dt;
        if (trap.x < trap.minX) {
          trap.x = trap.minX;
          trap.dir = 1;
        }
        if (trap.x + trap.w > trap.maxX) {
          trap.x = trap.maxX - trap.w;
          trap.dir = -1;
        }
      }

      if (player.dead_timer > 0) {
        player.dead_timer -= dt;
      } else {
        const oxygenDrain = active_mode().oxygen_drain;
        player.oxygen = Math.max(0, player.oxygen - oxygenDrain * dt);
        if (player.oxygen <= 0) {
          audio.hitTrap();
          respawn("Out of oxygen! Respawning...", false, "Oxygen depleted");
        }

        const left = is_down("arrowleft", "a");
        const right = is_down("arrowright", "d");
        const target_dir = (right ? 1 : 0) - (left ? 1 : 0);
        const speed_cap = player.speed_boost_timer > 0 ? physics.max_speed * 1.42 : physics.max_speed;

        if (target_dir !== 0) {
          player.vx += target_dir * physics.run_accel * dt;
        } else {
          const decel = physics.run_decel * dt;
          if (Math.abs(player.vx) <= decel) {
            player.vx = 0;
          } else {
            player.vx -= Math.sign(player.vx) * decel;
          }
        }

        player.vx = Math.max(-speed_cap, Math.min(speed_cap, player.vx));

        if (is_down("arrowup", "w", " ", "space")) {
          player.jump_grace_timer = 0.12;
        } else {
          player.jump_grace_timer = Math.max(0, player.jump_grace_timer - dt);
        }

        if (player.jump_grace_timer > 0 && player.on_ground) {
          player.vy = -physics.jump_velocity;
          player.on_ground = false;
          player.jump_grace_timer = 0;
          audio.jump();
        }

        player.speed_boost_timer = Math.max(0, player.speed_boost_timer - dt);

        player.vy += physics.gravity * dt;
        player.vy = Math.min(player.vy, physics.terminal_velocity);

        move_and_collide(dt);

        run_interactions();
      }

      oxygen_fill.style.width = `${(player.oxygen / player.max_oxygen) * 100}%`;
      oxygen_fill.style.background = player.oxygen < 28
        ? "linear-gradient(90deg, #ff6a6a, #ffb16a)"
        : "linear-gradient(90deg, #43c9ff, #84ecff)";
      score_text.textContent = `Score: ${player.score}`;
      timer_text.textContent = `Time: ${format_timer(elapsed_seconds)}`;
      render_high_score_hud();
      update_depth_tracker();

      status_timer = Math.max(0, status_timer - dt);
      if (status_timer === 0) status_el.classList.remove("show");
      run_summary_timer = Math.max(0, run_summary_timer - dt);
      if (run_summary_timer === 0 && run_summary_box) run_summary_box.classList.remove("show");

      update_camera(dt);
    }

    function move_and_collide(dt) {
      player.on_ground = false;

      player.x += player.vx * dt;
      for (const block of solid_blocks()) {
        if (!rects_overlap(player, block)) continue;
        if (player.vx > 0) {
          player.x = block.x - player.w;
        } else if (player.vx < 0) {
          player.x = block.x + block.w;
        }
        player.vx = 0;
      }

      player.y += player.vy * dt;
      for (const block of solid_blocks()) {
        if (!rects_overlap(player, block)) continue;
        if (player.vy > 0) {
          player.y = block.y - player.h;
          player.vy = 0;
          player.on_ground = true;
        } else if (player.vy < 0) {
          player.y = block.y + block.h;
          player.vy = 0;
        }
      }

      if (player.y + player.h > WORLD_HEIGHT - 10) {
        audio.hitTrap();
        respawn("You fell into the abyss!", false, "Fell into the abyss");
        return;
      }
      if (player.y < 0) {
        player.y = 0;
        player.vy = 0;
      }
    }

    // Keep interactions centralized so collision side-effects happen in a stable order.
    function run_interactions() {
      for (const trap of level.traps) {
        if (rects_overlap(player, trap)) {
          audio.hitTrap();
          respawn("You hit a trap! Respawning...", false, "Impaled by trap");
          return;
        }
      }

      for (const trap of level.moving_traps) {
        if (rects_overlap(player, trap)) {
          audio.hitTrap();
          respawn("Crushed by a moving obstacle!", false, "Crushed by moving trap");
          return;
        }
      }

      for (const pill of level.oxygen_pills) {
        if (pill.collected) continue;
        if (circle_rect_overlap(pill, player)) {
          pill.collected = true;
          player.oxygen = Math.min(player.max_oxygen, player.oxygen + pill.amount);
          audio.oxygen();
          show_status(`Oxygen +${pill.amount}`);
        }
      }

      for (const boost of level.boosts) {
        if (!rects_overlap(player, boost)) continue;
        if (boost.type === "jump") {
          player.vy = -Math.max(physics.jump_velocity * 1.25, 720);
          audio.jump();
          show_status("Jump boost!");
        } else {
          player.speed_boost_timer = Math.max(player.speed_boost_timer, 2.2);
          show_status("Speed boost!");
        }
      }

      for (const item of level.collectibles) {
        if (item.got) continue;
        if (circle_rect_overlap(item, player)) {
          item.got = true;
          player.score += active_mode().collectible_score;
          audio.collectible();
        }
      }

      for (const cp of level.checkpoints) {
        if (rects_overlap(player, cp) && cp.id > player.checkpoint_id) {
          set_checkpoint(cp.id);
        }
      }

      if (rects_overlap(player, level.goal)) {
        player.won = true;
        audio.win();
        show_status("You reached the underground civilization. You survived!", 5);
      }
    }

    function update_camera(dt) {
      const viewport_w = window.innerWidth;
      const viewport_h = window.innerHeight;

      const target_x = player.x + player.w * 0.5 - viewport_w * 0.5;
      const target_y = player.y + player.h * 0.5 - viewport_h * 0.55;

      const lerp = 1 - Math.pow(0.001, dt);
      camera.x += (target_x - camera.x) * lerp;
      camera.y += (target_y - camera.y) * lerp;

      camera.x = Math.max(0, Math.min(WORLD_WIDTH - viewport_w, camera.x));
      camera.y = Math.max(0, Math.min(WORLD_HEIGHT - viewport_h, camera.y));
    }

    function render() {
      const w = window.innerWidth;
      const h = window.innerHeight;

      const depth = Math.max(0, Math.min(1, (camera.y + h * 0.4 - SURFACE_Y) / (WORLD_HEIGHT - SURFACE_Y)));
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, depth < 0.5 ? underground_theme.sky_top : underground_theme.deep_top);
      bg.addColorStop(1, depth < 0.5 ? underground_theme.sky_bottom : underground_theme.deep_bottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      if (depth < 0.35) {
        const alpha = 0.35 - depth;
        ctx.fillStyle = `rgba(255,255,255,${alpha * 0.7})`;
        for (let i = 0; i < 80; i += 1) {
          const sx = (i * 173) % (w + 70);
          const sy = ((i * 211) % 340) + 10;
          ctx.fillRect(sx, sy, 2, 2);
        }
      }

      ctx.save();
      ctx.translate(-camera.x, -camera.y);

      ctx.fillStyle = underground_theme.surface_strip;
      ctx.fillRect(0, SURFACE_Y, WORLD_WIDTH, 22);
      ctx.drawImage(underground_layer, 0, 0);

      const g = level.goal;
      const grad = ctx.createRadialGradient(g.x + g.w / 2, g.y + g.h / 2, 10, g.x + g.w / 2, g.y + g.h / 2, 160);
      grad.addColorStop(0, "rgba(120,255,170,0.35)");
      grad.addColorStop(1, "rgba(120,255,170,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(g.x - 120, g.y - 120, g.w + 240, g.h + 240);

      for (const p of level.platforms) {
        ctx.fillStyle = "#4e5f77";
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.fillRect(p.x, p.y, p.w, 4);
      }
      for (const wall of level.walls.slice(2)) {
        ctx.fillStyle = "#3e4558";
        ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      }

      for (const trap of level.traps) {
        draw_spikes(trap.x, trap.y, trap.w, trap.h);
      }
      for (const trap of level.moving_traps) {
        ctx.fillStyle = "#ff4f63";
        ctx.fillRect(trap.x, trap.y, trap.w, trap.h);
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.fillRect(trap.x, trap.y, trap.w, 3);
      }

      for (const pill of level.oxygen_pills) {
        if (pill.collected) continue;
        ctx.beginPath();
        ctx.fillStyle = "#6be9ff";
        ctx.arc(pill.x, pill.y, pill.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.fillStyle = "#ddfbff";
        ctx.arc(pill.x - 3, pill.y - 3, Math.max(2, pill.r * 0.35), 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.fillStyle = "rgba(6, 48, 70, 0.9)";
        ctx.font = "700 9px 'Courier New', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("O2", pill.x, pill.y + 0.5);
        ctx.restore();
      }

      for (const boost of level.boosts) {
        if (boost.type === "jump") {
          ctx.fillStyle = "#ffdb59";
        } else {
          ctx.fillStyle = "#c778ff";
        }
        ctx.fillRect(boost.x, boost.y, boost.w, boost.h);
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.fillRect(boost.x + 4, boost.y + 4, boost.w - 8, boost.h - 8);
      }

      for (const item of level.collectibles) {
        if (item.got) continue;
        ctx.beginPath();
        ctx.fillStyle = "#ffd663";
        ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const cp of level.checkpoints) {
        ctx.fillStyle = "#b9c7dc";
        ctx.fillRect(cp.x, cp.y, cp.w, cp.h);

        ctx.fillStyle = cp.id === player.checkpoint_id ? "#65ff99" : "#8c98ae";
        ctx.beginPath();
        ctx.moveTo(cp.x + cp.w, cp.y + 6);
        ctx.lineTo(cp.x + cp.w + 20, cp.y + 13);
        ctx.lineTo(cp.x + cp.w, cp.y + 20);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = "#5df2a6";
      ctx.fillRect(level.goal.x, level.goal.y, level.goal.w, level.goal.h);
      ctx.fillStyle = "rgba(0,0,0,0.33)";
      ctx.fillRect(level.goal.x + 8, level.goal.y + 10, level.goal.w - 16, level.goal.h - 20);

      draw_player();

      ctx.restore();

      if (game_paused) {
        ctx.fillStyle = "rgba(4, 7, 12, 0.5)";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#e8f4ff";
        ctx.font = "700 clamp(18px, 3vw, 34px) Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("PAUSED", w / 2, h / 2 - 8);
        ctx.font = "500 clamp(12px, 1.6vw, 16px) Inter, system-ui, sans-serif";
        ctx.fillText("Press P to resume", w / 2, h / 2 + 22);
      }
    }

    function draw_spikes(x, y, w, h) {
      const count = Math.max(3, Math.floor(w / 16));
      const tooth = w / count;
      ctx.fillStyle = "#ff6f7f";
      for (let i = 0; i < count; i += 1) {
        const sx = x + i * tooth;
        ctx.beginPath();
        ctx.moveTo(sx, y + h);
        ctx.lineTo(sx + tooth / 2, y);
        ctx.lineTo(sx + tooth, y + h);
        ctx.closePath();
        ctx.fill();
      }
    }

    function draw_player() {
      const x = player.x;
      const y = player.y;

      if (astronaut_image_ready) {
        ctx.drawImage(
          astronaut_image,
          x + player_visual.draw_offset_x,
          y + player_visual.draw_offset_y,
          player.w + player_visual.draw_extra_width,
          player.h + player_visual.draw_extra_height
        );
        return;
      }

      ctx.fillStyle = "#d8e4ff";
      ctx.fillRect(x, y + 8, player.w, player.h - 8);
      ctx.fillStyle = "#a6c4ff";
      ctx.fillRect(x + 4, y, player.w - 8, 16);
      ctx.fillStyle = "#4fb7ff";
      ctx.fillRect(x + 7, y + 3, player.w - 14, 9);
      ctx.fillStyle = "#9aa7bf";
      ctx.fillRect(x - 5, y + 11, 5, 18);
      ctx.fillStyle = "#8390a9";
      ctx.fillRect(x + 2, y + player.h - 4, 9, 4);
      ctx.fillRect(x + player.w - 11, y + player.h - 4, 9, 4);
    }

    function frame(now) {
      const raw_dt = (now - last_time) / 1000;
      last_time = now;
      const dt = Math.min(0.033, raw_dt);

      update(dt);
      render();

      requestAnimationFrame(frame);
    }


