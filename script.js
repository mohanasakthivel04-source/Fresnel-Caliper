(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelEl = document.getElementById("levelValue");
  const scoreEl = document.getElementById("scoreValue");
  const streakEl = document.getElementById("streakValue");
  const timeEl = document.getElementById("timeValue");
  const livesEl = document.getElementById("livesValue");
  const progressTextEl = document.getElementById("progressText");
  const progressBarEl = document.getElementById("progressBar");
  const statusEl = document.getElementById("statusValue");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlaySubtitle = document.getElementById("overlaySubtitle");
  const finalStats = document.getElementById("finalStats");
  const finalScoreEl = document.getElementById("finalScore");
  const bestPrecisionEl = document.getElementById("bestPrecision");
  const startBtn = document.getElementById("startBtn");
  const muteBtn = document.getElementById("muteBtn");
  const loadingBox = document.getElementById("loadingBox");
  const loadingBar = document.getElementById("loadingBar");
  const loadingPercent = document.getElementById("loadingPercent");
  const loadingStatus = document.getElementById("loadingStatus");

  // Fixed 16:9 logical resolution
  const LOGICAL_WIDTH = 1280;
  const LOGICAL_HEIGHT = 720;
  const CALIPER_CX = 720;
  const CALIPER_CY = 300;

  const stars = Array.from({ length: 55 }, (_, i) => ({
    x: ((i * 233) % 1240) + 20,
    y: ((i * 137) % 340) + 18,
    r: (i % 3) * 0.6 + 0.8,
    phase: i * 0.7,
  }));

  const explorer = {
    x: 150,
    y: 472,
    vx: 0,
    speed: 170,
    facing: 1,
    walkCycle: 0,
    minX: 44,
    maxX: 390,
  };

  const PRISM_PARTS = [
    { name: "Crown Prism", targetMm: 50.0, toleranceMm: 2.5, color: "#38bdf8", sides: 3 },
    { name: "Flint Wedge", targetMm: 75.0, toleranceMm: 2.5, color: "#facc15", sides: 4 },
    { name: "Quartz Block", targetMm: 100.0, toleranceMm: 2.5, color: "#a78bfa", sides: 6 },
  ];
  const PX_PER_MM = 2; // 1 mm = 2 px
  const clouds = [
    { x: 180, y: 115, scale: 1.1, speed: 12 },
    { x: 560, y: 82, scale: 0.85, speed: 8.5 },
    { x: 960, y: 138, scale: 1.25, speed: 10 },
  ];

  const compasses = [];
  const collectEffects = [];

  const state = {
    running: false,
    paused: false,
    muted: false,
    dpr: 1,
    level: 1,
    levelProgress: 0,
    levelGoal: 5,
    score: 0,
    streak: 0,
    lives: 3,
    maxLives: 3,
    timeLeft: 60,
    status: "STANDBY",
    bestPrecision: 0,
    caliperLeftX: CALIPER_CX - 70,
    caliperRightX: CALIPER_CX + 70,
    activeNode: null, // "left" | "right" | null
    prismIndex: 0,
    currentPrism: PRISM_PARTS[0],
    prismSlideX: 0,
    targetPulse: 0,
    envTime: 0,
    beamAngle: -0.18,
    feedbackText: "",
    feedbackAlpha: 0,
    feedbackColor: "#38bdf8",
    keys: { left: false, right: false },
    pointerActive: false,
    pointerTargetX: null,
    lastTime: 0,
  };

  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === "suspended" && !state.paused && !state.muted) {
      audioCtx.resume();
    }
  }

  function playSound(type) {
    if (state.muted || state.paused) return;
    ensureAudio();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === "correct") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (type === "wrong") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.linearRampToValueAtTime(125, now + 0.22);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (type === "collect") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.setValueAtTime(987.77, now + 0.06);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    muteBtn.textContent = state.muted ? "🔇" : "🔊";
    if (audioCtx) {
      if (state.muted) {
        audioCtx.suspend();
      } else if (!state.paused) {
        audioCtx.resume();
      }
    }
  }

  function resize() {
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(LOGICAL_WIDTH * state.dpr);
    canvas.height = Math.floor(LOGICAL_HEIGHT * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  }

  function spawnTarget() {
    state.currentPrism = PRISM_PARTS[state.prismIndex % PRISM_PARTS.length];
    state.prismIndex += 1;
    state.prismSlideX = 180;
    state.targetPulse = 0;
  }

  function spawnCompass() {
    const minX = explorer.minX + 20;
    const maxX = explorer.maxX - 20;
    let x = minX + Math.random() * (maxX - minX);
    if (Math.abs(x - explorer.x) < 55) {
      x = explorer.x < (minX + maxX) / 2 ? maxX - 20 : minX + 20;
    }
    compasses.push({
      x,
      y: 452,
      radius: 13,
      collected: false,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  function startGame() {
    ensureAudio();
    state.running = true;
    state.level = 1;
    state.levelProgress = 0;
    state.levelGoal = 5;
    state.score = 0;
    state.streak = 0;
    state.lives = state.maxLives;
    state.timeLeft = 60;
    state.status = "CALIBRATING";
    state.bestPrecision = 0;
    state.caliperLeftX = CALIPER_CX - 70;
    state.caliperRightX = CALIPER_CX + 70;
    state.activeNode = null;
    state.prismIndex = 0;
    state.feedbackAlpha = 0;
    compasses.length = 0;
    collectEffects.length = 0;
    spawnCompass();
    spawnTarget();
    updateHUD();
    overlay.classList.add("hidden");
    state.lastTime = performance.now();
  }

  function endGame(reason = "Session ended.") {
    state.running = false;
    state.status = "COMPLETE";
    updateHUD();
    overlayTitle.textContent = "CALIBRATION COMPLETE";
    overlaySubtitle.textContent = `${reason} Reached Level ${state.level}.`;
    finalScoreEl.textContent = String(state.score);
    bestPrecisionEl.textContent = `${state.bestPrecision.toFixed(1)}%`;
    finalStats.classList.remove("hidden");
    startBtn.textContent = "CALIBRATE AGAIN";
    overlay.classList.remove("hidden");
  }

  function updateHUD() {
    levelEl.textContent = String(state.level);
    scoreEl.textContent = String(state.score);
    streakEl.textContent = `${state.streak}x`;
    timeEl.textContent = `${Math.ceil(state.timeLeft)}s`;
    livesEl.textContent = "♥".repeat(state.lives) + "♡".repeat(Math.max(0, state.maxLives - state.lives));
    progressTextEl.textContent = `${state.levelProgress}/${state.levelGoal}`;
    progressBarEl.style.width = `${(state.levelProgress / state.levelGoal) * 100}%`;
    statusEl.textContent = state.status;
  }

  function lockMeasurement() {
    if (!state.running) return;

    const measuredPx = state.caliperRightX - state.caliperLeftX;
    const measuredMm = measuredPx / PX_PER_MM;
    const { targetMm, toleranceMm, name } = state.currentPrism;
    const diffMm = Math.abs(measuredMm - targetMm);
    const precision = Math.max(0, (1 - diffMm / targetMm) * 100);

    if (precision > state.bestPrecision) {
      state.bestPrecision = precision;
    }

    if (diffMm <= 0.8) {
      state.streak += 1;
      state.levelProgress += 1;
      const points = 120 + state.streak * 25 + state.level * 15;
      state.score += points;
      state.status = "PERFECT";
      state.feedbackText = `PERFECT! ${name} Sorted +${points}`;
      state.feedbackColor = "#34d399";
      playSound("correct");
    } else if (diffMm <= toleranceMm) {
      state.streak += 1;
      state.levelProgress += 1;
      const points = 70 + state.streak * 10 + state.level * 10;
      state.score += points;
      state.status = "SORTED";
      state.feedbackText = `WITHIN TOLERANCE +${points}`;
      state.feedbackColor = "#38bdf8";
      playSound("correct");
    } else {
      state.streak = 0;
      state.lives = Math.max(0, state.lives - 1);
      state.status = "OUT OF SPEC";
      const hint = measuredMm < targetMm ? "TOO NARROW" : "TOO WIDE";
      state.feedbackText = `${hint} (-1 ♥)`;
      state.feedbackColor = "#f87171";
      playSound("wrong");
      if (state.lives <= 0) {
        state.feedbackAlpha = 1;
        endGame("Out of lives.");
        return;
      }
    }

    if (state.levelProgress >= state.levelGoal) {
      state.level += 1;
      state.levelProgress = 0;
      state.timeLeft = Math.min(90, state.timeLeft + 10);
      state.status = `LEVEL ${state.level}`;
      state.feedbackText = `LEVEL ${state.level}! +10s`;
      state.feedbackColor = "#facc15";
    }

    state.feedbackAlpha = 1;
    updateHUD();
    spawnTarget();
  }

  function update(dt) {
    if (state.paused) return;

    state.envTime += dt;
    state.beamAngle = Math.sin(state.envTime * 0.55) * 0.22 - 0.06;

    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x - 140 > LOGICAL_WIDTH) c.x = -140;
    }

    if (!state.running) return;

    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (state.timeLeft <= 0) {
      updateHUD();
      endGame();
      return;
    }

    const adjustSpeed = 140;
    if (state.keys.left) {
      state.caliperLeftX += adjustSpeed * dt;
      state.caliperRightX -= adjustSpeed * dt;
    }
    if (state.keys.right) {
      state.caliperLeftX -= adjustSpeed * dt;
      state.caliperRightX += adjustSpeed * dt;
    }

    // Clamp two-node Vernier Caliper jaws
    state.caliperLeftX = Math.max(CALIPER_CX - 180, Math.min(CALIPER_CX - 16, state.caliperLeftX));
    state.caliperRightX = Math.min(CALIPER_CX + 180, Math.max(CALIPER_CX + 16, state.caliperRightX));

    if (state.prismSlideX > 0) {
      state.prismSlideX = Math.max(0, state.prismSlideX - 420 * dt);
    }

    // Explorer movement & animation (clamped inside playable coastal headland)
    explorer.vx = 0;
    if (state.keys.left) {
      explorer.vx = -explorer.speed;
      explorer.facing = -1;
      state.pointerTargetX = null;
    } else if (state.keys.right) {
      explorer.vx = explorer.speed;
      explorer.facing = 1;
      state.pointerTargetX = null;
    } else if (state.pointerTargetX !== null) {
      const dx = state.pointerTargetX - explorer.x;
      if (Math.abs(dx) > 4) {
        explorer.vx = Math.sign(dx) * explorer.speed;
        explorer.facing = Math.sign(dx);
      } else {
        explorer.x = state.pointerTargetX;
        state.pointerTargetX = null;
      }
    }
    explorer.x = Math.max(explorer.minX, Math.min(explorer.maxX, explorer.x + explorer.vx * dt));
    if (Math.abs(explorer.vx) > 0) {
      explorer.walkCycle += dt * 10;
    } else {
      explorer.walkCycle = 0;
    }

    // Compass collision detection (prevent duplicate collection)
    for (let i = compasses.length - 1; i >= 0; i--) {
      const c = compasses[i];
      if (c.collected) continue;
      const dx = explorer.x - c.x;
      const dy = (explorer.y - 20) - c.y;
      if (Math.hypot(dx, dy) <= c.radius + 16) {
        c.collected = true;
        compasses.splice(i, 1);
        const reward = 50;
        state.score += reward;
        updateHUD();
        playSound("collect");
        collectEffects.push({ x: c.x, y: c.y, alpha: 1, ringR: 12, text: `+${reward}` });
        spawnCompass();
      }
    }

    for (let i = collectEffects.length - 1; i >= 0; i--) {
      const fx = collectEffects[i];
      fx.y -= 28 * dt;
      fx.ringR += 42 * dt;
      fx.alpha -= 1.6 * dt;
      if (fx.alpha <= 0) collectEffects.splice(i, 1);
    }
    state.targetPulse += dt * 3;

    if (state.feedbackAlpha > 0) {
      state.feedbackAlpha = Math.max(0, state.feedbackAlpha - dt * 1.4);
    }

    updateHUD();
  }

  function drawCoastalScene() {
    // Twilight sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 490);
    skyGrad.addColorStop(0, "#050b16");
    skyGrad.addColorStop(0.55, "#0d1f38");
    skyGrad.addColorStop(1, "#18334f");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, 490);

    // Stars
    for (const s of stars) {
      const twinkle = 0.45 + 0.45 * Math.sin(state.envTime * 1.8 + s.phase);
      ctx.fillStyle = `rgba(226, 232, 240, ${twinkle.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moon & halo
    const moonX = 1060;
    const moonY = 125;
    const moonGlow = ctx.createRadialGradient(moonX, moonY, 16, moonX, moonY, 115);
    moonGlow.addColorStop(0, "rgba(241, 245, 249, 0.32)");
    moonGlow.addColorStop(1, "rgba(241, 245, 249, 0)");
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 115, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(moonX, moonY, 28, 0, Math.PI * 2);
    ctx.fill();

    // Moving coastal clouds
    for (const c of clouds) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale, c.scale);
      ctx.fillStyle = "rgba(148, 163, 184, 0.14)";
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.arc(34, -8, 26, 0, Math.PI * 2);
      ctx.arc(66, 2, 22, 0, Math.PI * 2);
      ctx.arc(-32, 4, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ocean
    const seaGrad = ctx.createLinearGradient(0, 480, 0, LOGICAL_HEIGHT);
    seaGrad.addColorStop(0, "#0b2239");
    seaGrad.addColorStop(1, "#040d18");
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 480, LOGICAL_WIDTH, LOGICAL_HEIGHT - 480);

    // Moon & beacon water reflections
    for (let i = 0; i < 14; i++) {
      const ry = 492 + i * 16;
      const shimmer = Math.sin(state.envTime * 2.4 + i * 0.9) * 10;
      const rw = Math.max(12, 54 - i * 2.5);
      ctx.fillStyle = `rgba(226, 232, 240, ${0.18 - i * 0.01})`;
      ctx.fillRect(moonX - rw / 2 + shimmer, ry, rw, 3);

      const beaconRefX = 520 + Math.sin(state.beamAngle) * 380 + shimmer * 0.7;
      ctx.fillStyle = `rgba(250, 204, 21, ${0.14 - i * 0.008})`;
      ctx.fillRect(beaconRefX - rw * 0.8, ry + 4, rw * 1.6, 2.5);
    }

    // Animated ocean swells
    for (let row = 0; row < 4; row++) {
      const baseY = 505 + row * 48;
      ctx.beginPath();
      ctx.moveTo(0, baseY);
      for (let x = 0; x <= LOGICAL_WIDTH; x += 32) {
        const y = baseY + Math.sin(x * 0.012 + state.envTime * (1.2 + row * 0.25) + row) * (4 + row * 1.5);
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.18 - row * 0.03})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Lighthouse beam from lantern room (235, 255)
    const lanternX = 235;
    const lanternY = 255;
    ctx.save();
    ctx.translate(lanternX, lanternY);
    ctx.rotate(state.beamAngle);
    const beamGrad = ctx.createLinearGradient(0, 0, 1050, 0);
    beamGrad.addColorStop(0, "rgba(250, 204, 21, 0.34)");
    beamGrad.addColorStop(0.55, "rgba(250, 204, 21, 0.1)");
    beamGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(1050, -155);
    ctx.lineTo(1050, 155);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Rocky coastal headland
    ctx.fillStyle = "#0b1320";
    ctx.beginPath();
    ctx.moveTo(0, 520);
    ctx.lineTo(110, 480);
    ctx.lineTo(240, 468);
    ctx.lineTo(355, 515);
    ctx.lineTo(440, 620);
    ctx.lineTo(480, LOGICAL_HEIGHT);
    ctx.lineTo(0, LOGICAL_HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Lighthouse tower
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(205, 472);
    ctx.lineTo(216, 285);
    ctx.lineTo(254, 285);
    ctx.lineTo(265, 472);
    ctx.closePath();
    ctx.fill();

    // Red/crimson lighthouse bands
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(210, 405);
    ctx.lineTo(213, 355);
    ctx.lineTo(257, 355);
    ctx.lineTo(260, 405);
    ctx.closePath();
    ctx.fill();

    // Gallery deck
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(208, 276, 54, 10);

    // Lantern room
    ctx.fillStyle = "rgba(250, 204, 21, 0.9)";
    ctx.fillRect(220, 244, 30, 32);

    // Lantern roof
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(215, 244);
    ctx.lineTo(235, 224);
    ctx.lineTo(255, 244);
    ctx.closePath();
    ctx.fill();
  }

  function drawCaliperGameplay() {
    const prism = state.currentPrism;
    const targetPx = prism.targetMm * PX_PER_MM;
    const halfW = targetPx / 2;
    const px = CALIPER_CX + state.prismSlideX;
    const py = CALIPER_CY;
    const jawLeft = state.caliperLeftX;
    const jawRight = state.caliperRightX;
    const measuredMm = (jawRight - jawLeft) / PX_PER_MM;
    const deltaMm = measuredMm - prism.targetMm;
    const inSpec = Math.abs(deltaMm) <= prism.toleranceMm;

    // Alignment indicator lines from prism edges to caliper jaws
    const alignColor = inSpec ? "rgba(52, 211, 153, 0.75)" : "rgba(250, 204, 21, 0.45)";
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = alignColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px - halfW, py - 42);
    ctx.lineTo(px - halfW, py + 58);
    ctx.moveTo(px + halfW, py - 42);
    ctx.lineTo(px + halfW, py + 58);
    ctx.stroke();
    ctx.restore();

    // Colorful faceted prism part
    ctx.save();
    ctx.translate(px, py);
    const prismGrad = ctx.createLinearGradient(-halfW, -40, halfW, 40);
    prismGrad.addColorStop(0, `${prism.color}88`);
    prismGrad.addColorStop(0.5, `${prism.color}44`);
    prismGrad.addColorStop(1, `${prism.color}aa`);
    ctx.fillStyle = prismGrad;
    ctx.strokeStyle = prism.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (prism.sides === 3) {
      ctx.moveTo(0, -44);
      ctx.lineTo(halfW, 34);
      ctx.lineTo(-halfW, 34);
    } else if (prism.sides === 4) {
      ctx.rect(-halfW, -32, targetPx, 64);
    } else {
      ctx.moveTo(-halfW, 0);
      ctx.lineTo(-halfW * 0.55, -36);
      ctx.lineTo(halfW * 0.55, -36);
      ctx.lineTo(halfW, 0);
      ctx.lineTo(halfW * 0.55, 36);
      ctx.lineTo(-halfW * 0.55, 36);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Width label on prism
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${prism.targetMm.toFixed(1)} mm`, 0, 5);
    ctx.restore();

    // Target part header
    ctx.fillStyle = "rgba(248, 250, 252, 0.95)";
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      `${prism.name}  •  Target: ${prism.targetMm.toFixed(1)} mm (±${prism.toleranceMm.toFixed(1)} mm)`,
      CALIPER_CX,
      CALIPER_CY - 82
    );

    // Metallic Vernier Caliper main scale beam
    const beamY = CALIPER_CY + 58;
    const beamGrad = ctx.createLinearGradient(0, beamY - 12, 0, beamY + 12);
    beamGrad.addColorStop(0, "#cbd5e1");
    beamGrad.addColorStop(0.5, "#64748b");
    beamGrad.addColorStop(1, "#94a3b8");
    ctx.fillStyle = beamGrad;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.5;
    ctx.fillRect(CALIPER_CX - 195, beamY - 12, 390, 24);
    ctx.strokeRect(CALIPER_CX - 195, beamY - 12, 390, 24);

    // Detailed measurement scale markings (every 5 px = 2.5 mm, major every 20 px = 10 mm)
    ctx.strokeStyle = "#0f172a";
    ctx.fillStyle = "#0f172a";
    ctx.font = "700 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.beginPath();
    for (let offset = -180; offset <= 180; offset += 5) {
      const tx = CALIPER_CX + offset;
      const isMajor = offset % 40 === 0;
      const isMed = offset % 20 === 0;
      const tickH = isMajor ? 11 : isMed ? 8 : 4;
      ctx.moveTo(tx, beamY - 12);
      ctx.lineTo(tx, beamY - 12 + tickH);
      if (isMajor) {
        ctx.fillText(String(Math.abs(offset / PX_PER_MM)), tx, beamY + 8);
      }
    }
    ctx.stroke();

    // Metallic left & right caliper jaws
    const jawTop = CALIPER_CY - 54;
    const jawBottom = beamY + 14;
    const jawGrad = ctx.createLinearGradient(0, jawTop, 0, jawBottom);
    jawGrad.addColorStop(0, "#e2e8f0");
    jawGrad.addColorStop(0.5, "#94a3b8");
    jawGrad.addColorStop(1, "#475569");

    ctx.fillStyle = jawGrad;
    ctx.strokeStyle = inSpec ? "#34d399" : "#0f172a";
    ctx.lineWidth = 2;

    // Left metallic jaw
    ctx.beginPath();
    ctx.moveTo(jawLeft, jawTop);
    ctx.lineTo(jawLeft + 10, jawTop + 12);
    ctx.lineTo(jawLeft + 10, jawBottom);
    ctx.lineTo(jawLeft - 6, jawBottom);
    ctx.lineTo(jawLeft - 6, jawTop + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right metallic jaw
    ctx.beginPath();
    ctx.moveTo(jawRight, jawTop);
    ctx.lineTo(jawRight - 10, jawTop + 12);
    ctx.lineTo(jawRight - 10, jawBottom);
    ctx.lineTo(jawRight + 6, jawBottom);
    ctx.lineTo(jawRight + 6, jawTop + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Draggable node handles
    for (const [node, nx] of [
      ["left", jawLeft],
      ["right", jawRight],
    ]) {
      const isSelected = state.activeNode === node;
      ctx.fillStyle = isSelected ? "#facc15" : inSpec ? "#34d399" : "#38bdf8";
      ctx.beginPath();
      ctx.arc(nx, beamY, isSelected ? 9 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#060d18";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Clear live measurement feedback
    const liveHint = inSpec
      ? `ALIGNED (${deltaMm >= 0 ? "+" : ""}${deltaMm.toFixed(1)} mm) — Click or Press Space to Sort`
      : deltaMm < 0
      ? `TOO NARROW by ${Math.abs(deltaMm).toFixed(1)} mm`
      : `TOO WIDE by ${deltaMm.toFixed(1)} mm`;

    ctx.fillStyle = inSpec ? "#34d399" : "#facc15";
    ctx.font = "700 14px system-ui, sans-serif";
    ctx.fillText(`Measured: ${measuredMm.toFixed(1)} mm  •  ${liveHint}`, CALIPER_CX, beamY + 36);

    if (state.feedbackAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = state.feedbackAlpha;
      ctx.fillStyle = state.feedbackColor;
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.fillText(state.feedbackText, CALIPER_CX, CALIPER_CY - 112);
      ctx.restore();
    }
  }

  function drawExplorer() {
    const isWalking = Math.abs(explorer.vx) > 0;
    const stride = isWalking ? Math.sin(explorer.walkCycle) : 0;
    const bob = isWalking
      ? Math.abs(Math.cos(explorer.walkCycle)) * 2.5
      : Math.sin(state.envTime * 2.6) * 1.4;

    ctx.save();
    ctx.translate(explorer.x, explorer.y - bob);
    ctx.scale(explorer.facing, 1);

    // Backpack (behind torso)
    ctx.fillStyle = "#b45309";
    ctx.fillRect(-13, -34, 9, 17);
    ctx.fillStyle = "#d97706";
    ctx.fillRect(-12, -32, 7, 5);

    // Legs
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-2, -16);
    ctx.lineTo(-2 + stride * 7, 0);
    ctx.moveTo(2, -16);
    ctx.lineTo(2 - stride * 7, 0);
    ctx.stroke();

    // Coastal jacket / torso
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(-6, -34, 12, 19);

    // Arm
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -31);
    ctx.lineTo(-stride * 6, -19);
    ctx.stroke();

    // Head
    ctx.fillStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(0, -41, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Explorer beanie/hat
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(0, -43, 6.8, Math.PI, 0);
    ctx.fill();

    ctx.restore();
  }

  function drawCompasses() {
    for (const c of compasses) {
      if (c.collected) continue;
      const bobY = c.y + Math.sin(state.envTime * 3.2 + c.bobPhase) * 3.5;

      ctx.save();
      ctx.translate(c.x, bobY);

      // Outer glow
      ctx.fillStyle = "rgba(250, 204, 21, 0.22)";
      ctx.beginPath();
      ctx.arc(0, 0, c.radius + 5, 0, Math.PI * 2);
      ctx.fill();

      // Compass body
      ctx.fillStyle = "#0f172a";
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Compass needle
      ctx.fillStyle = "#f87171";
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(3, 0);
      ctx.lineTo(-3, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(3, 0);
      ctx.lineTo(-3, 0);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    // Collection animations
    for (const fx of collectEffects) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, fx.alpha);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#34d399";
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(fx.text, fx.x, fx.y - 12);
      ctx.restore();
    }
  }

  function draw() {
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    drawCoastalScene();
    drawCompasses();
    drawExplorer();
    drawCaliperGameplay();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - state.lastTime) / 1000);
    state.lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resize);

  window.addEventListener("keydown", (e) => {
    if ((e.code === "KeyP" || e.code === "Escape") && state.running) {
      state.paused = !state.paused;
      if (state.paused) {
        state.keys.left = false;
        state.keys.right = false;
        state.pointerActive = false;
        if (audioCtx) audioCtx.suspend();
      } else if (audioCtx && !state.muted) {
        audioCtx.resume();
      }
      state.status = state.paused ? "PAUSED" : "CALIBRATING";
      updateHUD();
      return;
    }
    if (!state.running || state.paused) return;
    if (e.code === "ArrowLeft" || e.code === "KeyA") state.keys.left = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") state.keys.right = true;
    if (e.code === "Space") {
      e.preventDefault();
      lockMeasurement();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.running) {
      state.paused = true;
      state.keys.left = false;
      state.keys.right = false;
      state.pointerActive = false;
      state.status = "PAUSED";
      if (audioCtx) audioCtx.suspend();
      updateHUD();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") state.keys.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") state.keys.right = false;
  });

  function getLogicalCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }

  canvas.addEventListener("pointermove", (e) => {
    if (!state.running || state.paused) return;
    const { x } = getLogicalCoords(e);
    if (state.activeNode === "left") {
      state.caliperLeftX = Math.max(CALIPER_CX - 180, Math.min(CALIPER_CX - 16, x));
    } else if (state.activeNode === "right") {
      state.caliperRightX = Math.min(CALIPER_CX + 180, Math.max(CALIPER_CX + 16, x));
    } else if (state.pointerActive) {
      state.pointerTargetX = Math.max(explorer.minX, Math.min(explorer.maxX, x));
    }
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (!state.running || state.paused) return;
    state.pointerActive = true;
    const { x, y } = getLogicalCoords(e);
    const beamY = CALIPER_CY + 58;

    if (Math.hypot(x - state.caliperLeftX, y - beamY) <= 22) {
      state.activeNode = "left";
    } else if (Math.hypot(x - state.caliperRightX, y - beamY) <= 22) {
      state.activeNode = "right";
    } else if (x <= explorer.maxX + 30 && y >= 400) {
      state.pointerTargetX = Math.max(explorer.minX, Math.min(explorer.maxX, x));
    } else {
      lockMeasurement();
    }
  });

  window.addEventListener("pointerup", () => {
    state.pointerActive = false;
    state.activeNode = null;
  });

  window.addEventListener("pointercancel", () => {
    state.pointerActive = false;
    state.activeNode = null;
  });

  startBtn.addEventListener("click", startGame);
  muteBtn.addEventListener("click", toggleMute);

  function runLoadingSequence() {
    let progress = 0;
    const stepMs = 30;
    const timer = setInterval(() => {
      progress = Math.min(100, progress + 2.5);
      loadingBar.style.width = `${progress}%`;
      loadingPercent.textContent = `${Math.round(progress)}%`;

      if (progress >= 60 && progress < 100) {
        loadingStatus.textContent = "Aligning coastal lighthouse beam...";
      } else if (progress >= 100) {
        clearInterval(timer);
        loadingStatus.textContent = "Optics ready";
        setTimeout(() => {
          loadingBox.classList.add("hidden");
          startBtn.classList.remove("hidden");
        }, 220);
      }
    }, stepMs);
  }

  resize();
  state.lastTime = performance.now();
  requestAnimationFrame(loop);
  runLoadingSequence();
})();
