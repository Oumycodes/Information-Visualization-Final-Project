// background.js: a fixed starfield with meteors streaking across it, drawn behind the page.
// Stops when the tab is hidden; under prefers-reduced-motion it draws the stars once and stays still.

(function () {
  const canvas = document.createElement("canvas");
  canvas.id = "space";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let W = 0, H = 0, dpr = 1, stars = [], meteors = [], nextSpawn = 0, last = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round((W * H) / 2600);
    stars = Array.from({ length: n }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() < 0.08 ? 1.3 + Math.random() * 0.8 : 0.4 + Math.random() * 0.8,
      a: 0.35 + Math.random() * 0.6,
      tw: Math.random() * Math.PI * 2,
      sp: 0.6 + Math.random() * 1.8,
      tint: Math.random() < 0.15 ? "#ffd9b0" : Math.random() < 0.2 ? "#bcd4ff" : "#ffffff",
    }));
    if (still) drawStars(0);
  }

  function drawSky() {
    const g = ctx.createRadialGradient(W * 0.75, H * 0.1, 0, W * 0.75, H * 0.1, Math.max(W, H) * 0.9);
    g.addColorStop(0, "#1b1840");
    g.addColorStop(0.45, "#0b0d24");
    g.addColorStop(1, "#04050d");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // faint nebula haze
    const n = ctx.createRadialGradient(W * 0.15, H * 0.85, 0, W * 0.15, H * 0.85, W * 0.5);
    n.addColorStop(0, "rgba(120, 60, 160, 0.16)");
    n.addColorStop(1, "rgba(120, 60, 160, 0)");
    ctx.fillStyle = n;
    ctx.fillRect(0, 0, W, H);
  }

  function drawStars(t) {
    drawSky();
    for (const s of stars) {
      const a = still ? s.a : s.a * (0.65 + 0.35 * Math.sin(s.tw + t * 0.001 * s.sp));
      ctx.globalAlpha = a;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function spawn() {
    const fireball = Math.random() < 0.18;
    const angle = (Math.PI / 180) * (22 + Math.random() * 22); // falling down to the left
    const speed = fireball ? 0.55 + Math.random() * 0.25 : 0.8 + Math.random() * 0.7; // px per ms
    meteors.push({
      x: W * (0.25 + Math.random() * 0.95),
      y: -40 + Math.random() * H * 0.35,
      vx: -Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      len: fireball ? 260 + Math.random() * 160 : 110 + Math.random() * 140,
      head: fireball ? 3.2 : 1.6 + Math.random() * 0.8,
      life: 0,
      max: fireball ? 2600 : 1100 + Math.random() * 900,
      fireball,
    });
  }

  function drawMeteor(m) {
    const p = m.life / m.max;
    const fade = p < 0.1 ? p / 0.1 : p > 0.75 ? (1 - p) / 0.25 : 1;
    const sp = Math.hypot(m.vx, m.vy);
    const tx = m.x - (m.vx / sp) * m.len, ty = m.y - (m.vy / sp) * m.len;

    const grad = ctx.createLinearGradient(m.x, m.y, tx, ty);
    if (m.fireball) {
      grad.addColorStop(0, `rgba(255, 244, 220, ${fade})`);
      grad.addColorStop(0.15, `rgba(255, 170, 80, ${0.85 * fade})`);
      grad.addColorStop(0.5, `rgba(244, 114, 48, ${0.35 * fade})`);
      grad.addColorStop(1, "rgba(244, 114, 48, 0)");
    } else {
      grad.addColorStop(0, `rgba(255, 255, 255, ${fade})`);
      grad.addColorStop(0.3, `rgba(190, 215, 255, ${0.5 * fade})`);
      grad.addColorStop(1, "rgba(150, 190, 255, 0)");
    }
    ctx.strokeStyle = grad;
    ctx.lineCap = "round";
    ctx.lineWidth = m.head * 1.1;
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // glowing head
    const glow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.head * (m.fireball ? 9 : 5));
    glow.addColorStop(0, m.fireball ? `rgba(255, 220, 160, ${fade})` : `rgba(255, 255, 255, ${0.9 * fade})`);
    glow.addColorStop(0.35, m.fireball ? `rgba(255, 130, 50, ${0.45 * fade})` : `rgba(170, 200, 255, ${0.25 * fade})`);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.head * (m.fireball ? 9 : 5), 0, Math.PI * 2);
    ctx.fill();

    // sparks shed by fireballs
    if (m.fireball) {
      for (let i = 0; i < 4; i++) {
        const k = Math.random() * 0.35;
        ctx.fillStyle = `rgba(255, ${150 + Math.random() * 80 | 0}, 80, ${fade * (0.8 - k)})`;
        ctx.beginPath();
        ctx.arc(m.x + (tx - m.x) * k + (Math.random() - 0.5) * 6, m.y + (ty - m.y) * k + (Math.random() - 0.5) * 6, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function frame(t) {
    const dt = Math.min(50, t - (last || t));
    last = t;
    drawStars(t);
    if (t > nextSpawn) {
      spawn();
      if (Math.random() < 0.25) spawn(); // occasional pair
      nextSpawn = t + 700 + Math.random() * 1800;
    }
    for (const m of meteors) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life += dt;
      drawMeteor(m);
    }
    meteors = meteors.filter((m) => m.life < m.max && m.y < H + 200 && m.x > -400);
    raf = requestAnimationFrame(frame);
  }

  let raf = null;
  window.addEventListener("resize", resize);
  resize();
  if (!still) {
    raf = requestAnimationFrame(frame);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = null; }
      else if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
    });
  }
})();
