(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("scoreValue");
  const streakEl = document.getElementById("streakValue");
  const timeEl = document.getElementById("timeValue");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlaySubtitle = document.getElementById("overlaySubtitle");
  const finalStats = document.getElementById("finalStats");
  const finalScoreEl = document.getElementById("finalScore");
  const bestPrecisionEl = document.getElementById("bestPrecision");
  const startBtn = document.getElementById("startBtn");

  const state = {
    running: false,
    width: 0,
    height: 0,
    dpr: 1,
    score: 0,
    streak: 0,
    timeLeft: 60,
    bestPrecision: 0,
    caliperRadius: 90,
    targetRadius: 110,
    targetPulse: 0,
    feedbackText: "",
    feedbackAlpha: 0,
    feedbackColor: "#38bdf8",
    keys: { left: false, right: false },
    lastTime: 0,
  };

  function resize() {
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.width = window.innerWidth;
    state.height = window.innerHeight;
    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  }

  function spawnTarget() {
    const maxR = Math.min(state.width, state.height) * 0.34;
    const minR = 36;
    state.targetRadius = minR + Math.random() * Math.max(40, maxR - minR);
    state.targetPulse = 0;
  }

  function startGame() {
    state.running = true;
    state.score = 0;
    state.streak = 0;
    state.timeLeft = 60;
    state.bestPrecision = 0;
    state.caliperRadius = 90;
    state.feedbackAlpha = 0;
    spawnTarget();
    updateHUD();
    overlay.classList.add("hidden");
    state.lastTime = performance.now();
  }

  function endGame() {
    state.running = false;
    overlayTitle.textContent = "CALIBRATION COMPLETE";
    overlaySubtitle.textContent = "Your optical measurement session has ended.";
    finalScoreEl.textContent = String(state.score);
    bestPrecisionEl.textContent = `${state.bestPrecision.toFixed(1)}%`;
    finalStats.classList.remove("hidden");
    startBtn.textContent = "CALIBRATE AGAIN";
    overlay.classList.remove("hidden");
  }

  function updateHUD() {
    scoreEl.textContent = String(state.score);
    streakEl.textContent = `${state.streak}x`;
    timeEl.textContent = `${Math.ceil(state.timeLeft)}s`;
  }

  function lockMeasurement() {
    if (!state.running) return;

    const diff = Math.abs(state.caliperRadius - state.targetRadius);
    const errorRatio = diff / state.targetRadius;
    const precision = Math.max(0, (1 - errorRatio) * 100);

    if (precision > state.bestPrecision) {
      state.bestPrecision = precision;
    }

    if (errorRatio <= 0.03) {
      state.streak += 1;
      const points = 100 + state.streak * 25;
      state.score += points;
      state.feedbackText = `PERFECT! +${points}`;
      state.feedbackColor = "#34d399";
    } else if (errorRatio <= 0.1) {
      state.streak += 1;
      const points = 50 + state.streak * 10;
      state.score += points;
      state.feedbackText = `GOOD +${points}`;
      state.feedbackColor = "#38bdf8";
    } else {
      state.streak = 0;
      state.feedbackText = "MISS";
      state.feedbackColor = "#f87171";
    }

    state.feedbackAlpha = 1;
    updateHUD();
    spawnTarget();
  }

  function update(dt) {
    if (!state.running) return;

    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (state.timeLeft <= 0) {
      updateHUD();
      endGame();
      return;
    }

    const adjustSpeed = 190;
    if (state.keys.left) state.caliperRadius -= adjustSpeed * dt;
    if (state.keys.right) state.caliperRadius += adjustSpeed * dt;

    const maxR = Math.min(state.width, state.height) * 0.42;
    state.caliperRadius = Math.max(20, Math.min(maxR, state.caliperRadius));

    state.targetPulse += dt * 3;
    if (state.feedbackAlpha > 0) {
      state.feedbackAlpha = Math.max(0, state.feedbackAlpha - dt * 1.4);
    }

    updateHUD();
  }

  function draw() {
    const { width, height } = state;
    const cx = width / 2;
    const cy = height / 2;

    ctx.clearRect(0, 0, width, height);

    // Subtle optical grid
    ctx.strokeStyle = "rgba(56, 189, 248, 0.06)";
    ctx.lineWidth = 1;
    const step = 48;
    ctx.beginPath();
    for (let x = cx % step; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = cy % step; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // Target Fresnel rings
    const pulse = Math.sin(state.targetPulse) * 2;
    const ringCount = 4;
    for (let i = 0; i < ringCount; i++) {
      const r = Math.max(4, state.targetRadius - i * 14 + pulse);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle =
        i === 0
          ? "rgba(250, 204, 21, 0.9)"
          : `rgba(250, 204, 21, ${0.35 - i * 0.08})`;
      ctx.lineWidth = i === 0 ? 3 : 1.5;
      ctx.stroke();
    }

    // Caliper jaws (left & right vertical brackets)
    const jawXLeft = cx - state.caliperRadius;
    const jawXRight = cx + state.caliperRadius;
    const jawHeight = 76;

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Left jaw
    ctx.moveTo(jawXLeft + 14, cy - jawHeight / 2);
    ctx.lineTo(jawXLeft, cy - jawHeight / 2);
    ctx.lineTo(jawXLeft, cy + jawHeight / 2);
    ctx.lineTo(jawXLeft + 14, cy + jawHeight / 2);
    // Right jaw
    ctx.moveTo(jawXRight - 14, cy - jawHeight / 2);
    ctx.lineTo(jawXRight, cy - jawHeight / 2);
    ctx.lineTo(jawXRight, cy + jawHeight / 2);
    ctx.lineTo(jawXRight - 14, cy + jawHeight / 2);
    ctx.stroke();

    // Center axis & span readout
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(jawXLeft, cy);
    ctx.lineTo(jawXRight, cy);
    ctx.stroke();

    ctx.fillStyle = "rgba(241, 245, 249, 0.75)";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`Ø ${(state.caliperRadius * 2).toFixed(0)} px`, cx, cy + jawHeight / 2 + 24);

    // Feedback text
    if (state.feedbackAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = state.feedbackAlpha;
      ctx.fillStyle = state.feedbackColor;
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.fillText(state.feedbackText, cx, cy - jawHeight / 2 - 28);
      ctx.restore();
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - state.lastTime) / 1000);
    state.lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // Input handlers
  window.addEventListener("resize", resize);

  window.addEventListener("keydown", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") state.keys.left = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") state.keys.right = true;
    if (e.code === "Space" && state.running) {
      e.preventDefault();
      lockMeasurement();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") state.keys.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") state.keys.right = false;
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!state.running) return;
    const cx = state.width / 2;
    const dist = Math.abs(e.clientX - cx);
    const maxR = Math.min(state.width, state.height) * 0.42;
    state.caliperRadius = Math.max(20, Math.min(maxR, dist));
  });

  canvas.addEventListener("pointerdown", () => {
    if (state.running) lockMeasurement();
  });

  startBtn.addEventListener("click", startGame);

  // Initialize
  resize();
  state.lastTime = performance.now();
  requestAnimationFrame(loop);
})();
