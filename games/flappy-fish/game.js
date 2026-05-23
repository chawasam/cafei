(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const W = 400;
  const H = 700;
  const TOTAL_OBSTACLES = 100;
  const CHECKPOINT_INTERVAL = 10;

  const GRAVITY = 0.48;
  const FLAP_FORCE = -7.2;

  const OBS_WIDTH = 50;
  const FISH_X = 80;
  const FISH_W = 36;
  const FISH_H = 24;

  const STATE = { MENU: 0, PLAYING: 1, DEAD: 2, ENDING: 3, WON: 4 };
  let state = STATE.MENU;
  let gameTime = 0;

  let fish = { y: H / 2, vy: 0, rotation: 0 };
  let obstacles = [];
  let score = 0;
  let highScore = parseInt(localStorage.getItem('flappyFishHigh') || '0', 10);
  let checkpoint = 0;
  let nextObstacleId = 0;
  let scrollX = 0;
  let currentSpeed = 3;
  let bubbles = [];
  let scale = 1;

  let bgLayers = [
    { speed: 0.2, x: 0 },
    { speed: 0.5, x: 0 },
    { speed: 0.8, x: 0 },
  ];

  let endingTimer = 0;

  // --- Difficulty system ---

  const ZONES = [
    { name: 'Shallow Waters',  from: 0,  to: 19,  gap: 155, speed: 2.8, spacing: 210, moveChance: 0,    wideChance: 0,    narrowChance: 0,    maxDelta: 80,  color: '#4a9' },
    { name: 'Open Sea',        from: 20, to: 39,  gap: 140, speed: 3.2, spacing: 195, moveChance: 0.15, wideChance: 0.1,  narrowChance: 0,    maxDelta: 120, color: '#3a8' },
    { name: 'Coral Maze',      from: 40, to: 59,  gap: 128, speed: 3.6, spacing: 180, moveChance: 0.25, wideChance: 0.15, narrowChance: 0.1,  maxDelta: 180, color: '#d84' },
    { name: 'The Abyss',       from: 60, to: 79,  gap: 118, speed: 4.0, spacing: 168, moveChance: 0.3,  wideChance: 0.2,  narrowChance: 0.15, maxDelta: 280, color: '#c55' },
    { name: 'Death Trench',    from: 80, to: 99,  gap: 108, speed: 4.4, spacing: 155, moveChance: 0.35, wideChance: 0.2,  narrowChance: 0.25, maxDelta: 999, color: '#a33' },
  ];

  function getZone(id) {
    for (const z of ZONES) {
      if (id >= z.from && id <= z.to) return z;
    }
    return ZONES[ZONES.length - 1];
  }

  function getObstacleType(id) {
    const zone = getZone(id);
    const r = seededRandom(id * 31 + 97);
    if (r < zone.narrowChance) return 'narrow';
    if (r < zone.narrowChance + zone.wideChance) return 'wide';
    if (r < zone.narrowChance + zone.wideChance + zone.moveChance) return 'moving';
    return 'static';
  }

  function getObstacleGap(id, type) {
    const zone = getZone(id);
    let gap = zone.gap;
    if (type === 'narrow') gap -= 20;
    if (type === 'wide') gap += 10;
    return gap;
  }

  function getObstacleWidth(type) {
    if (type === 'wide') return 70;
    return OBS_WIDTH;
  }

  // Seeded RNG with proper mixing
  function seededRandom(seed) {
    let s = seed | 0;
    s = ((s >> 16) ^ s) * 0x45d9f3b | 0;
    s = ((s >> 16) ^ s) * 0x45d9f3b | 0;
    s = (s >> 16) ^ s;
    return (s & 0x7fffffff) / 0x7fffffff;
  }

  let prevGapY = H / 2;

  function getGapY(id, gap) {
    const zone = getZone(id);
    const margin = 60;
    const minY = margin;
    const maxY = H - gap - margin;

    // Raw random target across full range
    const r = seededRandom(id * 17 + 41);
    let target = minY + r * (maxY - minY);

    // Clamp delta from previous gap based on zone
    const delta = target - prevGapY;
    if (Math.abs(delta) > zone.maxDelta) {
      target = prevGapY + Math.sign(delta) * zone.maxDelta;
    }
    target = Math.max(minY, Math.min(maxY, target));

    prevGapY = target;
    return target;
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const ratio = W / H;
    let cw, ch;
    if (winW / winH < ratio) {
      cw = winW;
      ch = winW / ratio;
    } else {
      ch = winH;
      cw = winH * ratio;
    }
    canvas.width = cw * dpr;
    canvas.height = ch * dpr;
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    scale = cw / W;
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  }

  // --- Drawing ---

  function drawBackground() {
    const zone = getZone(score);
    const zoneProgress = (score - zone.from) / (zone.to - zone.from + 1);

    let topColor, midColor, bottomColor;
    if (score < 200) {
      topColor = '#0e5a8a';
      midColor = '#0c6a8e';
      bottomColor = '#0a4560';
    } else if (score < 400) {
      topColor = '#0a4d7b';
      midColor = '#0b5a7e';
      bottomColor = '#083a50';
    } else if (score < 600) {
      topColor = '#0a3d6b';
      midColor = '#0c4a6e';
      bottomColor = '#062a3a';
    } else if (score < 800) {
      topColor = '#061e3a';
      midColor = '#08304e';
      bottomColor = '#041528';
    } else {
      topColor = '#030f20';
      midColor = '#051a2e';
      bottomColor = '#020a15';
    }

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, topColor);
    grad.addColorStop(0.5, midColor);
    grad.addColorStop(1, bottomColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    drawParallaxLayer(0, 'rgba(8, 30, 50, 0.6)', 120, 600);
    drawParallaxLayer(1, 'rgba(10, 60, 80, 0.5)', 80, 400);
    drawParallaxLayer(2, 'rgba(15, 50, 70, 0.7)', 50, 250);
    drawLightRays();
  }

  function drawParallaxLayer(layerIdx, color, period, yBase) {
    const layer = bgLayers[layerIdx];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + period; x += 10) {
      const nx = x - (layer.x % period);
      const y = yBase + Math.sin((nx + layer.x) * 0.015) * 30
                      + Math.sin((nx + layer.x) * 0.008) * 20;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawLightRays() {
    const opacity = score < 600 ? 0.06 : score < 800 ? 0.03 : 0.01;
    ctx.save();
    ctx.globalAlpha = opacity;
    for (let i = 0; i < 5; i++) {
      const x = 60 + i * 80;
      ctx.fillStyle = '#87ceeb';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 30, 0);
      ctx.lineTo(x + 60, H * 0.6);
      ctx.lineTo(x - 20, H * 0.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBubbles() {
    for (const b of bubbles) {
      ctx.save();
      ctx.globalAlpha = b.alpha;
      ctx.strokeStyle = 'rgba(180, 220, 255, 0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(200, 235, 255, 0.3)';
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawFish(x, y, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    ctx.fillStyle = '#ff8c42';
    ctx.beginPath();
    ctx.ellipse(0, 0, FISH_W / 2, FISH_H / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e06820';
    ctx.beginPath();
    ctx.moveTo(-FISH_W / 2, 0);
    ctx.lineTo(-FISH_W / 2 - 12, -10);
    ctx.lineTo(-FISH_W / 2 - 12, 10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(FISH_W / 4, -3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(FISH_W / 4 + 1.5, -3, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e06820';
    ctx.beginPath();
    ctx.moveTo(-4, -FISH_H / 2);
    ctx.lineTo(6, -FISH_H / 2 - 8);
    ctx.lineTo(10, -FISH_H / 2);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawObstacle(obs) {
    const gap = obs.gap;
    const gapY = obs.currentGapY;
    const x = obs.screenX;
    const w = obs.width;

    const bottomY = gapY + gap;
    const bottomH = H - bottomY;
    const topH = gapY;

    drawRock(x, bottomY, w, bottomH, false, obs.type);
    drawRock(x, 0, w, topH, true, obs.type);

    // Moving indicator
    if (obs.type === 'moving') {
      ctx.save();
      ctx.globalAlpha = 0.4 + Math.sin(gameTime * 0.1) * 0.2;
      ctx.strokeStyle = '#ff0';
      ctx.lineWidth = 2;
      const arrowX = x + w / 2;
      const arrowY1 = gapY + gap * 0.3;
      const arrowY2 = gapY + gap * 0.7;
      ctx.beginPath();
      ctx.moveTo(arrowX, arrowY1);
      ctx.lineTo(arrowX, arrowY2);
      ctx.moveTo(arrowX - 5, arrowY1 + 8);
      ctx.lineTo(arrowX, arrowY1);
      ctx.lineTo(arrowX + 5, arrowY1 + 8);
      ctx.moveTo(arrowX - 5, arrowY2 - 8);
      ctx.lineTo(arrowX, arrowY2);
      ctx.lineTo(arrowX + 5, arrowY2 - 8);
      ctx.stroke();
      ctx.restore();
    }

    // Narrow warning
    if (obs.type === 'narrow') {
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#f55';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('!', x + w / 2, gapY + gap / 2 + 5);
      ctx.restore();
    }
  }

  function drawRock(x, y, w, h, flipped, type) {
    if (h <= 0) return;
    ctx.save();

    let color1, color2;
    switch (type) {
      case 'moving':
        color1 = '#3a5a7a';
        color2 = '#4a7a9a';
        break;
      case 'narrow':
        color1 = '#5a3030';
        color2 = '#7a4040';
        break;
      case 'wide':
        color1 = '#3a4a2a';
        color2 = '#5a6a3a';
        break;
      default:
        color1 = '#2d5a4a';
        color2 = '#3a7a5a';
    }

    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, color1);
    grad.addColorStop(0.5, color2);
    grad.addColorStop(1, color1);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = type === 'narrow' ? '#d04040' : '#c0504d';
    const bumpY = flipped ? y + h : y;
    const bumpDir = flipped ? -1 : 1;
    const bumpCount = type === 'wide' ? 4 : 3;
    for (let i = 0; i < bumpCount; i++) {
      const bx = x + 8 + i * (w / bumpCount);
      const br = 5 + (i % 2) * 3;
      ctx.beginPath();
      ctx.arc(bx, bumpY - bumpDir * 2, br, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const lx = x + 10 + i * (w / 4);
      ctx.beginPath();
      ctx.moveTo(lx, y + 5);
      ctx.lineTo(lx + 3, y + h - 5);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawScore() {
    const zone = getZone(score);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(score + ' / ' + TOTAL_OBSTACLES, W / 2, 40);

    // Zone name
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = zone.color;
    ctx.fillText(zone.name, W / 2, 60);

    // Checkpoint
    if (checkpoint > 0) {
      ctx.font = '12px monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillText('checkpoint: ' + checkpoint, W / 2, 76);
    }

    // Speed indicator
    ctx.font = '11px monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.textAlign = 'right';
    ctx.fillText('spd: ' + currentSpeed.toFixed(1), W - 10, 20);
    ctx.textAlign = 'center';
  }

  function drawMenu() {
    drawBackground();
    drawBubbles();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Flappy Fish', W / 2, H * 0.25);

    drawFish(W / 2, H * 0.38, Math.sin(gameTime * 0.05) * 0.2);

    ctx.font = '18px monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('Press Space / Tap to Start', W / 2, H * 0.52);

    if (highScore > 0) {
      ctx.font = '16px monospace';
      ctx.fillStyle = 'rgba(255, 200, 100, 0.9)';
      ctx.fillText('Best: ' + highScore + ' / ' + TOTAL_OBSTACLES, W / 2, H * 0.60);
    }

    // Zone preview
    ctx.font = '13px monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText('- ZONES -', W / 2, H * 0.72);
    for (let i = 0; i < ZONES.length; i++) {
      const z = ZONES[i];
      ctx.fillStyle = z.color;
      ctx.font = '12px monospace';
      ctx.fillText((z.from + 1) + '-' + (z.to + 1) + '  ' + z.name, W / 2, H * 0.77 + i * 18);
    }
  }

  function drawDead() {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(0, 0, W, H);

    const zone = getZone(score);

    ctx.fillStyle = '#ff6666';
    ctx.font = 'bold 36px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Oops!', W / 2, H * 0.30);

    ctx.fillStyle = '#fff';
    ctx.font = '22px monospace';
    ctx.fillText('Score: ' + score, W / 2, H * 0.40);

    ctx.font = '14px monospace';
    ctx.fillStyle = zone.color;
    ctx.fillText(zone.name, W / 2, H * 0.46);

    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '16px monospace';
    ctx.fillText('Restart from checkpoint ' + checkpoint, W / 2, H * 0.55);

    ctx.font = '18px monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('Press Space / Tap', W / 2, H * 0.65);
  }

  // --- Cutscene particle system ---
  let cutsceneParticles = [];

  function spawnParticles(x, y, count, config) {
    for (let i = 0; i < count; i++) {
      const angle = config.angleMin + Math.random() * (config.angleMax - config.angleMin);
      const speed = config.speedMin + Math.random() * (config.speedMax - config.speedMin);
      cutsceneParticles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: config.life || 60,
        maxLife: config.life || 60,
        r: config.rMin + Math.random() * (config.rMax - config.rMin),
        color: config.colors[Math.floor(Math.random() * config.colors.length)],
        gravity: config.gravity || 0,
      });
    }
  }

  function updateParticles() {
    for (let i = cutsceneParticles.length - 1; i >= 0; i--) {
      const p = cutsceneParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.life--;
      if (p.life <= 0) cutsceneParticles.splice(i, 1);
    }
  }

  function drawParticles() {
    for (const p of cutsceneParticles) {
      ctx.save();
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (p.life / p.maxLife), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Scene timings (frames at 60fps)
  const SC1_END = 180;   // 3s free swim
  const SC2_END = 330;   // 2.5s hook
  const SC3_END = 510;   // 3s pull up
  const SC4_END = 720;   // 3.5s frying
  const SC5_END = 900;   // 3s plate
  const FADE_END = 960;  // 1s fade to black
  const TOTAL_END = 1020;

  let hookTriggered = false;
  let splashTriggered = false;
  let sizzleTimer = 0;

  function drawEnding() {
    const t = endingTimer;

    // --- SCENE 1: Free swim (0 - 180) ---
    if (t < SC1_END) {
      const p = t / SC1_END;
      drawScene1_FreeSwim(p, t);
      return;
    }

    // --- SCENE 2: Hook drops (180 - 330) ---
    if (t < SC2_END) {
      const p = (t - SC1_END) / (SC2_END - SC1_END);
      drawScene2_Hook(p, t);
      return;
    }

    // --- SCENE 3: Pull up through water surface (330 - 510) ---
    if (t < SC3_END) {
      const p = (t - SC2_END) / (SC3_END - SC2_END);
      drawScene3_PullUp(p, t);
      return;
    }

    // --- SCENE 4: Frying (510 - 720) ---
    if (t < SC4_END) {
      const p = (t - SC3_END) / (SC4_END - SC3_END);
      drawScene4_Frying(p, t);
      return;
    }

    // --- SCENE 5: Plate + THE END (720 - 900) ---
    if (t < SC5_END) {
      const p = (t - SC4_END) / (SC5_END - SC4_END);
      drawScene5_Plate(p, t);
      return;
    }

    // --- Fade to black + play again ---
    drawScene5_Plate(1, t);
    const fadeP = Math.min((t - SC5_END) / (FADE_END - SC5_END), 1);
    ctx.fillStyle = `rgba(0,0,0,${fadeP * 0.85})`;
    ctx.fillRect(0, 0, W, H);

    if (fadeP > 0.3) {
      ctx.save();
      ctx.globalAlpha = Math.min((fadeP - 0.3) / 0.3, 1);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 36px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('THE END', W / 2, H * 0.4);
      ctx.font = '15px monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText('Survived ' + TOTAL_OBSTACLES + ' obstacles...', W / 2, H * 0.50);
      ctx.fillText('but not the chef.', W / 2, H * 0.55);
      ctx.restore();
    }
    if (t >= FADE_END) {
      ctx.fillStyle = 'rgba(255,255,255,' + (0.5 + Math.sin(t * 0.06) * 0.3) + ')';
      ctx.font = '16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Tap / Space to play again', W / 2, H * 0.70);
    }
  }

  // ---- Scene 1: peaceful free swim ----
  function drawScene1_FreeSwim(p, t) {
    // Bright shallow water
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1a9dc0');
    grad.addColorStop(0.5, '#0e8aaa');
    grad.addColorStop(1, '#0a6080');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Sunlight rays (strong)
    ctx.save();
    ctx.globalAlpha = 0.12;
    for (let i = 0; i < 6; i++) {
      const rx = 30 + i * 70 + Math.sin(t * 0.01 + i) * 10;
      ctx.fillStyle = '#ffe4a0';
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + 25, 0);
      ctx.lineTo(rx + 50 + Math.sin(t * 0.008) * 15, H * 0.7);
      ctx.lineTo(rx - 15 + Math.sin(t * 0.012) * 10, H * 0.7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Floating seaweed
    for (let i = 0; i < 4; i++) {
      const sx = 60 + i * 100;
      ctx.strokeStyle = 'rgba(40, 140, 80, 0.4)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, H);
      for (let j = 0; j < 5; j++) {
        const sy = H - 30 - j * 30;
        const sxOff = Math.sin(t * 0.03 + i + j * 0.5) * 12;
        ctx.lineTo(sx + sxOff, sy);
      }
      ctx.stroke();
    }

    drawParticles();

    // Bubbles
    if (t % 8 === 0) {
      spawnParticles(W * 0.3 + Math.random() * W * 0.4, H * 0.8, 1, {
        angleMin: -Math.PI * 0.7, angleMax: -Math.PI * 0.3,
        speedMin: 0.5, speedMax: 1.2,
        rMin: 2, rMax: 6, life: 120,
        colors: ['rgba(180,220,255,0.5)', 'rgba(200,240,255,0.4)'],
        gravity: -0.01,
      });
    }

    // Fish swimming happily
    const fishX = W * 0.3 + p * W * 0.2;
    const fishY = H * 0.45 + Math.sin(t * 0.04) * 20;
    const fishRot = Math.sin(t * 0.06) * 0.15;

    // Happy tail wag (drawn via fish)
    drawFish(fishX, fishY, fishRot);

    // Smile overlay
    ctx.save();
    ctx.translate(fishX, fishY);
    ctx.rotate(fishRot);
    ctx.strokeStyle = '#c04010';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(FISH_W / 4 - 2, 3, 4, 0.1, Math.PI - 0.1);
    ctx.stroke();
    ctx.restore();
  }

  // ---- Scene 2: hook drops ----
  function drawScene2_Hook(p, t) {
    // Same water bg
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1a9dc0');
    grad.addColorStop(0.5, '#0e8aaa');
    grad.addColorStop(1, '#0a6080');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Dimming light rays
    ctx.save();
    ctx.globalAlpha = 0.08 * (1 - p * 0.5);
    for (let i = 0; i < 6; i++) {
      const rx = 30 + i * 70;
      ctx.fillStyle = '#ffe4a0';
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + 25, 0);
      ctx.lineTo(rx + 50, H * 0.7);
      ctx.lineTo(rx - 15, H * 0.7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    drawParticles();

    // Fishing line coming from top
    const lineX = W * 0.5;
    const hookDrop = Math.min(p * 1.8, 1);
    const hookY = -30 + hookDrop * (H * 0.48);
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lineX, 0);
    ctx.lineTo(lineX, hookY);
    ctx.stroke();

    // Hook
    ctx.strokeStyle = '#aaa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(lineX, hookY + 8, 8, 0, Math.PI);
    ctx.stroke();
    // Hook point
    ctx.fillStyle = '#ccc';
    ctx.beginPath();
    ctx.moveTo(lineX - 8, hookY + 8);
    ctx.lineTo(lineX - 10, hookY + 4);
    ctx.lineTo(lineX - 6, hookY + 6);
    ctx.fill();

    // Fish reacts
    const fishX = W * 0.5;
    const fishY = H * 0.45 + Math.sin(t * 0.04) * 10;

    if (p < 0.6) {
      // Still swimming, unaware
      drawFish(fishX, fishY, Math.sin(t * 0.06) * 0.1);
    } else {
      // Fish sees hook — shocked! freezes, then gets hooked
      const shockP = (p - 0.6) / 0.4;
      const jerkY = fishY - shockP * 15;
      drawFish(fishX, jerkY, -0.3 - shockP * 0.3);

      // ! mark
      if (shockP < 0.5) {
        ctx.save();
        ctx.globalAlpha = 1 - shockP * 2;
        ctx.fillStyle = '#ff3333';
        ctx.font = 'bold 32px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('!', fishX + 25, jerkY - 20);
        ctx.restore();
      }

      // Hook connects to fish
      if (shockP > 0.5) {
        ctx.strokeStyle = '#888';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(lineX, hookY);
        ctx.lineTo(fishX, jerkY - FISH_H / 2);
        ctx.stroke();
      }
    }
  }

  // ---- Scene 3: pull up through water ----
  function drawScene3_PullUp(p, t) {
    const waterSurface = H * 0.4;

    // Sky above water
    if (p > 0.35) {
      const skyShow = Math.min((p - 0.35) / 0.3, 1);
      const skyGrad = ctx.createLinearGradient(0, 0, 0, waterSurface);
      skyGrad.addColorStop(0, '#ff9a56');
      skyGrad.addColorStop(1, '#ffcc80');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, waterSurface * skyShow);
    }

    // Water
    const waterTop = p > 0.35 ? waterSurface : 0;
    const waterGrad = ctx.createLinearGradient(0, waterTop, 0, H);
    waterGrad.addColorStop(0, '#1a9dc0');
    waterGrad.addColorStop(1, '#0a6080');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, waterTop, W, H - waterTop);

    // Water surface ripples
    if (p > 0.3) {
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 5) {
        const wy = waterSurface + Math.sin(x * 0.05 + t * 0.08) * 4;
        x === 0 ? ctx.moveTo(x, wy) : ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    // Fishing line
    const lineX = W * 0.5;
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lineX, 0);

    // Fish rising — from deep to above water
    const fishY = H * 0.55 - p * (H * 0.55 - 80);
    ctx.lineTo(lineX, fishY - FISH_H / 2);
    ctx.stroke();

    // Fish struggling
    const wiggle = Math.sin(t * 0.3) * 12 * (1 - p * 0.5);
    const rot = Math.sin(t * 0.25) * 0.5;
    drawFish(lineX + wiggle, fishY, rot);

    drawParticles();

    // Water splash when breaking surface
    if (p > 0.35 && p < 0.55 && !splashTriggered) {
      splashTriggered = true;
      spawnParticles(lineX, waterSurface, 25, {
        angleMin: -Math.PI * 0.9, angleMax: -Math.PI * 0.1,
        speedMin: 2, speedMax: 6,
        rMin: 2, rMax: 5, life: 50,
        colors: ['#7dd3fc', '#38bdf8', '#bae6fd', '#fff'],
        gravity: 0.15,
      });
    }

    // Continuous drip particles after surfacing
    if (p > 0.5 && t % 6 === 0) {
      spawnParticles(lineX + wiggle, fishY + 10, 2, {
        angleMin: Math.PI * 0.2, angleMax: Math.PI * 0.8,
        speedMin: 0.5, speedMax: 2,
        rMin: 1, rMax: 3, life: 40,
        colors: ['#7dd3fc', '#38bdf8'],
        gravity: 0.1,
      });
    }

    // Light reflection on water
    if (p > 0.35) {
      ctx.save();
      ctx.globalAlpha = 0.15 + Math.sin(t * 0.05) * 0.05;
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 8; i++) {
        const sparkX = 40 + i * 50 + Math.sin(t * 0.04 + i * 2) * 8;
        ctx.beginPath();
        ctx.arc(sparkX, waterSurface - 2 + Math.sin(t * 0.06 + i) * 3, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ---- Scene 4: frying ----
  function drawScene4_Frying(p, t) {
    // Dark kitchen bg
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1a1a1a');
    grad.addColorStop(0.5, '#222');
    grad.addColorStop(1, '#111');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Warm glow from fire
    ctx.save();
    const glowR = 150 + Math.sin(t * 0.1) * 20;
    const fireGlow = ctx.createRadialGradient(W / 2, H * 0.55, 10, W / 2, H * 0.55, glowR);
    fireGlow.addColorStop(0, 'rgba(255, 100, 0, 0.15)');
    fireGlow.addColorStop(0.5, 'rgba(255, 60, 0, 0.08)');
    fireGlow.addColorStop(1, 'rgba(255, 30, 0, 0)');
    ctx.fillStyle = fireGlow;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const panX = W * 0.5;
    const panY = H * 0.50;

    // Chef silhouette
    ctx.fillStyle = '#0a0a0a';
    // Head
    ctx.beginPath();
    ctx.arc(panX - 80, panY - 130, 25, 0, Math.PI * 2);
    ctx.fill();
    // Chef hat
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(panX - 100, panY - 175, 40, 30);
    ctx.beginPath();
    ctx.arc(panX - 80, panY - 175, 22, Math.PI, 0);
    ctx.fill();
    // Body
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(panX - 100, panY - 105, 45, 90);
    // Arm (animated flipping)
    ctx.save();
    ctx.translate(panX - 58, panY - 80);
    ctx.rotate(0.3 + Math.sin(t * 0.05) * 0.15);
    ctx.fillRect(0, 0, 70, 10);
    ctx.restore();

    // Fire under pan
    for (let i = 0; i < 7; i++) {
      const fx = panX - 40 + i * 13;
      const fh = 18 + Math.sin(t * 0.2 + i * 1.3) * 10;
      const fw = 6 + Math.sin(t * 0.15 + i) * 2;
      ctx.fillStyle = i % 3 === 0 ? '#ff2200' : i % 3 === 1 ? '#ff6600' : '#ffaa00';
      ctx.beginPath();
      ctx.moveTo(fx, panY + 25);
      ctx.quadraticCurveTo(fx + fw / 2, panY + 25 + fh, fx + fw, panY + 25);
      ctx.fill();
    }

    // Fire sparks
    if (t % 4 === 0) {
      spawnParticles(panX + (Math.random() - 0.5) * 60, panY + 20, 2, {
        angleMin: -Math.PI * 0.8, angleMax: -Math.PI * 0.2,
        speedMin: 1, speedMax: 3,
        rMin: 1, rMax: 2.5, life: 30,
        colors: ['#ff4400', '#ffaa00', '#ffcc44', '#ff6600'],
        gravity: -0.03,
      });
    }

    // Pan
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.ellipse(panX, panY + 5, 65, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    // Pan rim highlight
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(panX, panY + 3, 65, 18, 0, 0, Math.PI);
    ctx.stroke();
    // Handle
    ctx.fillStyle = '#2a2a2a';
    ctx.save();
    ctx.translate(panX + 60, panY + 5);
    ctx.rotate(0.1);
    ctx.fillRect(0, -4, 55, 8);
    ctx.restore();

    // Fish on pan (cooking progression)
    if (p > 0.15) {
      const cookP = Math.min((p - 0.15) / 0.7, 1);
      ctx.save();
      ctx.translate(panX, panY - 2);
      ctx.rotate(Math.PI * 0.5 + Math.sin(t * 0.08) * 0.05);
      const r = Math.floor(255 - cookP * 120);
      const g = Math.floor(140 - cookP * 90);
      const b = Math.floor(66 - cookP * 50);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, FISH_W / 2 + 2, FISH_H / 2 + 1, 0, 0, Math.PI * 2);
      ctx.fill();
      // Eye X
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(FISH_W / 4 - 3, -5);
      ctx.lineTo(FISH_W / 4 + 3, 1);
      ctx.moveTo(FISH_W / 4 + 3, -5);
      ctx.lineTo(FISH_W / 4 - 3, 1);
      ctx.stroke();
      ctx.restore();
    }

    // Steam / smoke
    if (p > 0.3 && t % 5 === 0) {
      spawnParticles(panX + (Math.random() - 0.5) * 40, panY - 15, 2, {
        angleMin: -Math.PI * 0.7, angleMax: -Math.PI * 0.3,
        speedMin: 0.3, speedMax: 1,
        rMin: 4, rMax: 10, life: 80,
        colors: ['rgba(200,200,200,0.3)', 'rgba(180,180,180,0.2)', 'rgba(160,160,160,0.15)'],
        gravity: -0.02,
      });
    }

    // Oil sizzle particles
    if (p > 0.2 && t % 3 === 0) {
      spawnParticles(panX + (Math.random() - 0.5) * 50, panY, 1, {
        angleMin: -Math.PI * 0.9, angleMax: -Math.PI * 0.1,
        speedMin: 1, speedMax: 2.5,
        rMin: 1, rMax: 2, life: 15,
        colors: ['#ffee88', '#ffdd44'],
        gravity: 0.05,
      });
    }

    drawParticles();
  }

  // ---- Scene 5: plate serve ----
  function drawScene5_Plate(p, t) {
    // Warm restaurant bg
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#2a1a10');
    grad.addColorStop(0.5, '#3a2515');
    grad.addColorStop(1, '#1a0e08');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Table surface
    ctx.fillStyle = '#4a3020';
    ctx.fillRect(0, H * 0.55, W, H * 0.45);
    // Table edge highlight
    ctx.strokeStyle = '#6a4a35';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.55);
    ctx.lineTo(W, H * 0.55);
    ctx.stroke();

    // Warm ambient light
    ctx.save();
    const ambGlow = ctx.createRadialGradient(W / 2, H * 0.35, 20, W / 2, H * 0.35, 200);
    ambGlow.addColorStop(0, 'rgba(255, 200, 120, 0.08)');
    ambGlow.addColorStop(1, 'rgba(255, 150, 50, 0)');
    ctx.fillStyle = ambGlow;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const plateX = W / 2;
    const plateY = H * 0.52;

    // Plate (white, elegant)
    // Plate shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(plateX + 3, plateY + 5, 80, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    // Outer rim
    ctx.fillStyle = '#f0ece8';
    ctx.beginPath();
    ctx.ellipse(plateX, plateY, 78, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    // Inner plate
    ctx.fillStyle = '#faf8f5';
    ctx.beginPath();
    ctx.ellipse(plateX, plateY - 2, 62, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    // Rim gold accent
    ctx.strokeStyle = 'rgba(200, 170, 100, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(plateX, plateY, 75, 23, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Cooked fish on plate
    const slideIn = Math.min(p * 3, 1);
    const fishPlateX = plateX + (1 - slideIn) * 100;
    ctx.save();
    ctx.translate(fishPlateX, plateY - 6);
    ctx.rotate(0.1);
    // Golden brown fish
    ctx.fillStyle = '#b8722d';
    ctx.beginPath();
    ctx.ellipse(0, 0, FISH_W / 2 + 3, FISH_H / 2 + 2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Grill marks
    ctx.strokeStyle = 'rgba(80,40,10,0.4)';
    ctx.lineWidth = 1.5;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 6 - 5, -FISH_H / 2);
      ctx.lineTo(i * 6 + 5, FISH_H / 2);
      ctx.stroke();
    }
    // X eye
    ctx.strokeStyle = '#3a1a05';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(FISH_W / 4 - 2, -4);
    ctx.lineTo(FISH_W / 4 + 2, 0);
    ctx.moveTo(FISH_W / 4 + 2, -4);
    ctx.lineTo(FISH_W / 4 - 2, 0);
    ctx.stroke();
    ctx.restore();

    // Garnish: lemon slice
    if (slideIn >= 1) {
      const lemonAppear = Math.min((p - 0.33) * 4, 1);
      if (lemonAppear > 0) {
        ctx.save();
        ctx.globalAlpha = lemonAppear;
        ctx.fillStyle = '#f5e642';
        ctx.beginPath();
        ctx.arc(plateX + 28, plateY - 10, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#d4c030';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(plateX + 28, plateY - 10, 10, 0, Math.PI * 2);
        ctx.stroke();
        // Lemon segments
        ctx.strokeStyle = 'rgba(220, 190, 40, 0.5)';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(plateX + 28, plateY - 10);
          ctx.lineTo(plateX + 28 + Math.cos(i * Math.PI / 2) * 8, plateY - 10 + Math.sin(i * Math.PI / 2) * 8);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Parsley
      if (p > 0.5) {
        const herbAppear = Math.min((p - 0.5) * 4, 1);
        ctx.save();
        ctx.globalAlpha = herbAppear;
        ctx.fillStyle = '#3a8a3a';
        ctx.beginPath();
        ctx.ellipse(plateX - 25, plateY - 12, 6, 4, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(plateX - 20, plateY - 14, 5, 3, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Light steam wisps
    if (p > 0.3 && t % 8 === 0) {
      spawnParticles(plateX + (Math.random() - 0.5) * 30, plateY - 15, 1, {
        angleMin: -Math.PI * 0.6, angleMax: -Math.PI * 0.4,
        speedMin: 0.2, speedMax: 0.5,
        rMin: 3, rMax: 7, life: 90,
        colors: ['rgba(255,255,255,0.1)', 'rgba(255,255,255,0.07)'],
        gravity: -0.008,
      });
    }

    drawParticles();

    // Text fade in
    if (p > 0.6) {
      const textAlpha = Math.min((p - 0.6) / 0.3, 1);
      ctx.save();
      ctx.globalAlpha = textAlpha;
      ctx.fillStyle = '#e8d0a0';
      ctx.font = 'italic 18px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('Bon Appetit', W / 2, H * 0.28);
      ctx.restore();
    }
  }

  // --- Zone transition flash ---

  let zoneFlash = 0;
  let lastZoneIdx = 0;

  function drawZoneTransition() {
    if (zoneFlash <= 0) return;
    const zone = getZone(score);
    ctx.save();
    ctx.globalAlpha = zoneFlash * 0.4;
    ctx.fillStyle = zone.color;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    if (zoneFlash > 0.5) {
      ctx.save();
      ctx.globalAlpha = zoneFlash;
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 24px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(zone.name, W / 2, H / 2);
      ctx.restore();
    }
    zoneFlash -= 0.015;
  }

  // --- Update ---

  function spawnBubble() {
    if (Math.random() < 0.025) {
      bubbles.push({
        x: Math.random() * W,
        y: H + 10,
        r: 3 + Math.random() * 8,
        speed: 0.3 + Math.random() * 0.7,
        alpha: 0.3 + Math.random() * 0.4,
        wobble: Math.random() * Math.PI * 2,
      });
    }
  }

  function updateBubbles() {
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.y -= b.speed;
      b.x += Math.sin(b.wobble) * 0.3;
      b.wobble += 0.03;
      if (b.y + b.r < 0) bubbles.splice(i, 1);
    }
  }

  function initGame(fromCheckpoint) {
    const startFrom = fromCheckpoint ? checkpoint : 0;
    fish.y = H / 2;
    fish.vy = 0;
    fish.rotation = 0;
    score = startFrom;
    nextObstacleId = startFrom;
    scrollX = 0;
    obstacles = [];
    endingTimer = 0;
    cutsceneParticles = [];
    hookTriggered = false;
    splashTriggered = false;
    sizzleTimer = 0;
    zoneFlash = 0;
    lastZoneIdx = ZONES.findIndex(z => startFrom >= z.from && startFrom <= z.to);
    currentSpeed = getZone(startFrom).speed;
    prevGapY = H / 2;

    for (let i = 0; i < 5; i++) spawnObstacle();
  }

  function spawnObstacle() {
    if (nextObstacleId >= TOTAL_OBSTACLES) return;
    const id = nextObstacleId;
    const zone = getZone(id);
    const type = getObstacleType(id);
    const gap = getObstacleGap(id, type);
    const w = getObstacleWidth(type);
    const spacing = zone.spacing;
    const baseX = obstacles.length === 0
      ? W + 100
      : obstacles[obstacles.length - 1].baseX + spacing;

    const baseGapY = getGapY(id, gap);
    const moveAmp = type === 'moving' ? 30 + seededRandom(id * 17 + 53) * 30 : 0;
    const moveSpeed = type === 'moving' ? 0.02 + seededRandom(id * 23 + 71) * 0.02 : 0;
    const movePhase = type === 'moving' ? seededRandom(id * 41 + 19) * Math.PI * 2 : 0;

    obstacles.push({
      id,
      baseX,
      screenX: baseX - scrollX,
      baseGapY,
      currentGapY: baseGapY,
      gap,
      width: w,
      type,
      passed: false,
      moveAmp,
      moveSpeed,
      movePhase,
    });
    nextObstacleId++;
  }

  function flap() {
    if (state === STATE.MENU) {
      state = STATE.PLAYING;
      initGame(false);
      fish.vy = FLAP_FORCE;
    } else if (state === STATE.PLAYING) {
      fish.vy = FLAP_FORCE;
    } else if (state === STATE.DEAD) {
      state = STATE.PLAYING;
      initGame(true);
      fish.vy = FLAP_FORCE;
    } else if (state === STATE.WON) {
      state = STATE.MENU;
    }
  }

  function updatePlaying() {
    const zone = getZone(score);
    currentSpeed = zone.speed;

    fish.vy += GRAVITY;
    fish.y += fish.vy;
    fish.rotation = Math.max(-0.5, Math.min(fish.vy * 0.04, 1.2));

    scrollX += currentSpeed;

    for (const layer of bgLayers) {
      layer.x += currentSpeed * layer.speed;
    }

    // Zone transition check
    const curZoneIdx = ZONES.findIndex(z => score >= z.from && score <= z.to);
    if (curZoneIdx !== lastZoneIdx) {
      lastZoneIdx = curZoneIdx;
      zoneFlash = 1.0;
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obs = obstacles[i];
      obs.screenX = obs.baseX - scrollX;

      // Moving obstacles oscillate
      if (obs.type === 'moving') {
        obs.currentGapY = obs.baseGapY + Math.sin(gameTime * obs.moveSpeed + obs.movePhase) * obs.moveAmp;
        const minY = 50;
        const maxY = H - obs.gap - 50;
        obs.currentGapY = Math.max(minY, Math.min(maxY, obs.currentGapY));
      }

      if (!obs.passed && obs.screenX + obs.width < FISH_X) {
        obs.passed = true;
        score++;
        if (score > highScore) {
          highScore = score;
          localStorage.setItem('flappyFishHigh', String(highScore));
        }
        checkpoint = Math.floor(score / CHECKPOINT_INTERVAL) * CHECKPOINT_INTERVAL;
        if (score >= TOTAL_OBSTACLES) {
          state = STATE.ENDING;
          return;
        }
      }

      if (obs.screenX + obs.width < -50) {
        obstacles.splice(i, 1);
      }
    }

    const lastObs = obstacles[obstacles.length - 1];
    while (lastObs && lastObs.screenX < W + getZone(nextObstacleId).spacing && nextObstacleId < TOTAL_OBSTACLES) {
      spawnObstacle();
      if (obstacles[obstacles.length - 1].screenX >= W + getZone(nextObstacleId).spacing) break;
    }
    if (obstacles.length === 0 && nextObstacleId < TOTAL_OBSTACLES) spawnObstacle();

    // Collision
    if (fish.y - FISH_H / 2 < 0 || fish.y + FISH_H / 2 > H) {
      die();
      return;
    }

    for (const obs of obstacles) {
      const w = obs.width;
      if (obs.screenX > FISH_X + FISH_W / 2 + 4) continue;
      if (obs.screenX + w < FISH_X - FISH_W / 2 - 4) continue;

      const topBottom = obs.currentGapY;
      const bottomTop = obs.currentGapY + obs.gap;

      if (fish.y - FISH_H / 2 < topBottom || fish.y + FISH_H / 2 > bottomTop) {
        die();
        return;
      }
    }
  }

  function die() {
    state = STATE.DEAD;
  }

  function updateEnding() {
    endingTimer++;
    updateParticles();
    for (const layer of bgLayers) layer.x += 0.3 * layer.speed;
  }

  function update() {
    gameTime++;
    spawnBubble();
    updateBubbles();
    if (state === STATE.PLAYING) updatePlaying();
    else if (state === STATE.ENDING) updateEnding();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    if (state === STATE.MENU) {
      drawMenu();
      return;
    }

    drawBackground();
    drawBubbles();

    if (state === STATE.PLAYING || state === STATE.DEAD) {
      for (const obs of obstacles) drawObstacle(obs);
      drawFish(FISH_X, fish.y, fish.rotation);
      drawScore();
      drawZoneTransition();
    }

    if (state === STATE.DEAD) drawDead();

    if (state === STATE.ENDING || state === STATE.WON) {
      drawEnding();
      if (endingTimer >= TOTAL_END) state = STATE.WON;
    }
  }

  function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
  }

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); flap(); }
  });
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); flap(); });
  canvas.addEventListener('mousedown', (e) => { e.preventDefault(); flap(); });

  window.addEventListener('resize', resize);
  resize();
  loop();
})();
