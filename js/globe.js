// globe.js: opening view, "Replay 1800–2013".
// A rotating orthographic globe; as the year advances each record streaks in and lands.
// Witnessed falls are orange, finds are blue. The camera tilts south as Antarctic collecting begins.
// For finds the year is the year found. Records with no year (149) are not replayed.

function createGlobe(selector, app, world) {
  const S = 640;                       // canvas coordinate size (square)
  const R = S / 2 - 52;
  const root = d3.select(selector);
  const canvas = root.select("canvas").node();
  const ctx = canvas.getContext("2d");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const land = topojson.feature(world, world.objects.countries);
  const graticule = d3.geoGraticule10();
  const projection = d3.geoOrthographic().scale(R).translate([S / 2, S / 2]).clipAngle(90).precision(0.6);
  const path = d3.geoPath(projection, ctx);

  const Y0 = 1800, Y1 = 2013;
  const recs = app.data.filter((d) => d.year != null && d.year <= Y1).map((d) => ({
    ...d,
    t: Math.max(Y0, d.year) + Math.random(),          // spread within the year
  })).sort((a, b) => a.t - b.t);
  const RAD = Math.PI / 180;
  for (const d of recs) {
    d.cl = Math.cos(d.lat * RAD); d.sl = Math.sin(d.lat * RAD); d.lr = d.lon * RAD;
  }
  // fast orthographic projection for the many landed points (same math as d3 rotate([λ, φ]))
  function fastXY(d, cl0, sl0, cp, sp) {
    // rotate longitude by λ: cos/sin(lon + λ) by angle addition
    const cL = Math.cos(d.lr), sL = Math.sin(d.lr);
    const c = cL * cl0 - sL * sl0, s = sL * cl0 + cL * sl0;
    const x = d.cl * c, y = d.cl * s, z = d.sl;
    const xr = x * cp - z * sp;         // depth: > 0 is the visible side
    const zr = z * cp + x * sp;
    return [xr, S / 2 + R * y, S / 2 - R * zr];
  }

  const captions = [
    { y: 1800, text: "In the 1800s almost every record is a witnessed fall, seen by someone where people live: Europe, India, North America." },
    { y: 1912, text: "1912: the first Antarctic meteorite, Adelie Land, is picked up by Douglas Mawson's expedition. For 50 years it stays almost alone." },
    { y: 1969, text: "1969: a Japanese team finds nine meteorites on bare blue ice near the Yamato Mountains. Searchers realise the ice collects them." },
    { y: 1976, text: "1976 on: Japanese and US teams (ANSMET) return every season. Antarctica lights up. In 1979 alone, 3,043 finds, 99% of them Antarctic." },
    { y: 1990, text: "1990s: hunters turn to hot deserts. Sahara records jump to 1,649 this decade, where dark stones are easy to spot on pale sand." },
    { y: 2000, text: "2000s: Oman becomes a new hotspot, with 2,509 records in a decade. The witnessed falls keep their slow, steady pace throughout." },
    { y: 2013, text: "By 2013, 69% of all located records are Antarctic, and none were seen falling there. The map shows where people searched." },
  ];

  // soft blue glow, drawn once and stamped for every find
  const glowSprite = document.createElement("canvas");
  glowSprite.width = glowSprite.height = 24;
  {
    const g = glowSprite.getContext("2d");
    const r = g.createRadialGradient(12, 12, 0, 12, 12, 12);
    r.addColorStop(0, "rgba(190, 220, 255, 1)");
    r.addColorStop(0.25, "rgba(80, 150, 255, 0.9)");
    r.addColorStop(1, "rgba(37, 125, 224, 0)");
    g.fillStyle = r; g.fillRect(0, 0, 24, 24);
  }

  // state
  let year = still ? Y1 : Y0, playing = false, speed = 1, idx = 0, last = 0;
  let lambda = -20, phi = -15, userDragging = false, autoSpin = true;
  let streaks = [];
  const counts = { Fell: 0, Found: 0, ant: 0 };

  // controls
  const playBtn = root.select("#g-play");
  const slider = root.select("#g-year").attr("min", Y0).attr("max", Y1).attr("step", 1);
  root.select("#g-restart").on("click", () => { seek(Y0); setPlaying(true); });
  playBtn.on("click", () => {
    if (year >= Y1) seek(Y0);
    setPlaying(!playing);
  });
  root.selectAll("[data-speed]").on("click", function () {
    speed = +this.dataset.speed;
    root.selectAll("[data-speed]").attr("aria-checked", function () { return +this.dataset.speed === speed; });
  });
  slider.on("input", function () { setPlaying(false); seek(+this.value); });

  d3.select(canvas).call(d3.drag()
    .on("start", () => { userDragging = true; autoSpin = false; })
    .on("drag", (e) => {
      const k = 0.35 * (S / canvas.getBoundingClientRect().width);
      lambda += e.dx * k;
      phi = Math.max(-80, Math.min(80, phi - e.dy * k));
      if (!playing) draw(0);
    })
    .on("end", () => { userDragging = false; }));
  canvas.addEventListener("dblclick", () => { autoSpin = true; });

  function setPlaying(p) {
    playing = p;
    playBtn.text(p ? "Pause" : year >= Y1 ? "Replay" : "Play").attr("aria-pressed", p);
    if (p) { last = 0; requestAnimationFrame(tick); }
  }

  function seek(y) {
    year = y;
    streaks = [];
    idx = d3.bisector((d) => d.t).left(recs, year);
    recount();
    if (!playing) draw(0);
  }

  function recount() {
    counts.Fell = counts.Found = counts.ant = 0;
    for (let i = 0; i < idx; i++) {
      const d = recs[i];
      counts[d.fall]++;
      if (d.region === "Antarctica") counts.ant++;
    }
  }

  // years per second: brisk through the quiet centuries, slow through the surge
  const pace = (y) => (y < 1960 ? 9 : 2.2) * speed;
  // camera tilt follows the story: northern view early, swing south once Antarctica fills in
  const targetPhi = (y) => (y < 1968 ? -18 : y < 1976 ? -18 + (y - 1968) * 7 : 38);

  function tick(t) {
    if (!playing) return;
    const dt = Math.min(60, t - (last || t));
    last = t;
    year = Math.min(Y1 + 0.999, year + (pace(year) * dt) / 1000);

    while (idx < recs.length && recs[idx].t <= year) {
      const d = recs[idx++];
      counts[d.fall]++;
      if (d.region === "Antarctica") counts.ant++;
      if (streaks.length < 900) streaks.push({ d, age: 0 });
    }
    if (!userDragging) {
      phi += (targetPhi(year) - phi) * Math.min(1, dt / 900);
    }
    draw(dt);
    if (year >= Y1 + 0.999) { year = Y1; setPlaying(false); }
    requestAnimationFrame(tick);
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.getBoundingClientRect().width || S;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(w * dpr);
    const k = (w * dpr) / S;
    ctx.setTransform(k, 0, 0, k, 0, 0);
  }

  function draw(dt) {
    if (autoSpin && !userDragging) lambda += 0.006 * (dt || 0) * (playing ? 1 : 0.6);
    projection.rotate([lambda, phi]);
    const fell = app.color("--fell"), found = app.color("--found");
    ctx.clearRect(0, 0, S, S);

    // atmosphere glow
    const atm = ctx.createRadialGradient(S / 2, S / 2, R * 0.92, S / 2, S / 2, R * 1.16);
    atm.addColorStop(0, "rgba(120, 160, 255, 0.35)");
    atm.addColorStop(1, "rgba(120, 160, 255, 0)");
    ctx.fillStyle = atm;
    ctx.beginPath(); ctx.arc(S / 2, S / 2, R * 1.16, 0, Math.PI * 2); ctx.fill();

    // ocean with a lit limb
    const sea = ctx.createRadialGradient(S / 2 - R * 0.35, S / 2 - R * 0.4, R * 0.1, S / 2, S / 2, R);
    sea.addColorStop(0, "#1d3b6e");
    sea.addColorStop(1, "#07122a");
    ctx.fillStyle = sea;
    ctx.beginPath(); path({ type: "Sphere" }); ctx.fill();

    ctx.beginPath(); path(graticule);
    ctx.strokeStyle = "rgba(160, 190, 255, 0.10)"; ctx.lineWidth = 0.6; ctx.stroke();

    ctx.beginPath(); path(land);
    ctx.fillStyle = "#2c3a55"; ctx.fill();
    ctx.strokeStyle = "rgba(200, 215, 255, 0.18)"; ctx.lineWidth = 0.5; ctx.stroke();

    // landed records (front hemisphere only)
    const center = [-lambda, -phi];
    const cl0 = Math.cos(lambda * RAD), sl0 = Math.sin(lambda * RAD);
    const cp = Math.cos(phi * RAD), sp = Math.sin(phi * RAD);
    // finds glow additively, so places with thousands of finds in one spot burn white-hot
    ctx.globalCompositeOperation = "lighter";
    const falls = [];
    for (let i = 0; i < idx; i++) {
      const d = recs[i];
      const [depth, x, y] = fastXY(d, cl0, sl0, cp, sp);
      if (depth < 0.02) continue;
      if (d.fall === "Fell") { falls.push(x, y); continue; }
      ctx.globalAlpha = 0.16 * (0.4 + 0.6 * depth);
      ctx.drawImage(glowSprite, x - 6, y - 6, 12, 12);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = fell;
    for (let i = 0; i < falls.length; i += 2) {
      ctx.beginPath(); ctx.arc(falls[i], falls[i + 1], 2.1, 0, Math.PI * 2); ctx.fill();
    }

    // incoming streaks and impact flashes
    const IN = 520, FLASH = 700;
    for (const s of streaks) {
      s.age += dt;
      const d = s.d;
      if (d3.geoDistance(center, [d.lon, d.lat]) > Math.PI / 2) continue;
      const [x, y] = projection([d.lon, d.lat]);
      const col = d.fall === "Fell" ? "255, 150, 80" : "140, 190, 255";
      if (s.age < IN) {
        // come in from space: radially outward from the globe, bent toward the upper right
        let ux = x - S / 2, uy = y - S / 2;
        const n = Math.hypot(ux, uy) || 1;
        ux = ux / n * 0.7 + 0.5; uy = uy / n * 0.7 - 0.6;
        const k = 1 - s.age / IN, L = 90;
        const hx = x + ux * L * k, hy = y + uy * L * k;
        const g = ctx.createLinearGradient(hx, hy, hx + ux * 50, hy + uy * 50);
        g.addColorStop(0, `rgba(255, 255, 255, 0.95)`);
        g.addColorStop(0.25, `rgba(${col}, 0.7)`);
        g.addColorStop(1, `rgba(${col}, 0)`);
        ctx.strokeStyle = g; ctx.lineWidth = d.fall === "Fell" ? 2 : 1.3; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + ux * 50, hy + uy * 50); ctx.stroke();
      } else {
        const p = (s.age - IN) / FLASH;
        ctx.strokeStyle = `rgba(${col}, ${0.9 * (1 - p)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(x, y, 2 + p * (d.fall === "Fell" ? 14 : 8), 0, Math.PI * 2); ctx.stroke();
      }
    }
    streaks = streaks.filter((s) => s.age < IN + FLASH);

    // readouts
    const y = Math.min(Y1, Math.floor(year));
    root.select("#g-yearlabel").text(y);
    slider.property("value", y);
    root.select("#g-fell").text(fmt.int(counts.Fell));
    root.select("#g-found").text(fmt.int(counts.Found));
    const tot = counts.Fell + counts.Found;
    root.select("#g-ant").text(tot ? d3.format(".0%")(counts.ant / tot) : "0%");
    const cap = captions.filter((c) => c.y <= y).pop();
    const capEl = root.select("#g-caption");
    if (capEl.attr("data-y") !== String(cap.y)) {
      capEl.attr("data-y", cap.y).text(cap.text)
        .style("opacity", 0).transition().duration(still ? 0 : 400).style("opacity", 1);
    }
  }

  // idle spin while paused
  function idle(t) {
    if (!playing && autoSpin && !userDragging && !still && !document.hidden) {
      const dt = Math.min(60, t - (idle.last || t));
      draw(dt);
    }
    idle.last = t;
    requestAnimationFrame(idle);
  }

  window.addEventListener("resize", () => { resize(); draw(0); });
  resize();
  seek(year);
  if (still) {
    phi = targetPhi(Y1);
    setPlaying(false);
    draw(0);
  } else {
    requestAnimationFrame(idle);
    // start the replay the first time the globe comes into view
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); setPlaying(true); }
    }, { threshold: 0.4 });
    io.observe(canvas);
  }

  // self-check: the fast projection must agree with d3's
  projection.rotate([lambda, phi]);
  {
    const cl0 = Math.cos(lambda * RAD), sl0 = Math.sin(lambda * RAD), cp = Math.cos(phi * RAD), sp = Math.sin(phi * RAD);
    for (const d of recs.slice(0, 200)) {
      const [depth, x, y] = fastXY(d, cl0, sl0, cp, sp);
      if (depth <= 0.05) continue;
      const q = projection([d.lon, d.lat]);
      if (Math.hypot(q[0] - x, q[1] - y) > 0.5) { console.warn("globe projection mismatch", d.name, q, x, y); break; }
    }
  }

  return { name: "globe" };
}
