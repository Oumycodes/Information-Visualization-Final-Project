// map.js: view A, the world map (required geomap).
// Canvas draws ~32k points; an SVG on top holds the annotation and the box brush.
// Points live in a fixed 1000 x 500 coordinate space, so the brush box is stored in the same units.

function createMap(selector, app, world) {
  const W = 1000, H = 500;
  const root = d3.select(selector);
  const projection = d3.geoNaturalEarth1().fitExtent([[8, 8], [W - 8, H - 8]], { type: "Sphere" });
  const geoPath = d3.geoPath(projection);
  const land = topojson.feature(world, world.objects.countries);
  const borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);

  for (const d of app.data) {
    const p = projection([d.lon, d.lat]);
    d.px = p[0];
    d.py = p[1];
  }

  const canvas = root.append("canvas").attr("aria-hidden", true).node();
  const ctx = canvas.getContext("2d");
  const svg = root.append("svg")
    .attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "img")
    .attr("aria-label", "World map of meteorite records; most are concentrated in Antarctica and hot deserts");

  // annotation: Antarctica
  const all = app.data;
  const antShare = all.filter((d) => d.region === "Antarctica").length / all.length;
  const antFalls = all.filter((d) => d.region === "Antarctica" && d.fall === "Fell").length;
  const yAnt = projection([0, -60])[1];
  const annot = svg.append("g").attr("pointer-events", "none");
  annot.append("line")
    .attr("x1", 0).attr("x2", W).attr("y1", yAnt).attr("y2", yAnt)
    .attr("stroke", "currentColor").attr("stroke-opacity", 0.25).attr("stroke-dasharray", "4 4");
  annot.append("text").attr("class", "annot").attr("x", W - 12).attr("y", yAnt - 8).attr("text-anchor", "end")
    .text(`Antarctica: ${d3.format(".0%")(antShare)} of records, ${antFalls} witnessed falls`);
  const sahara = projection([-19, 21]);
  annot.append("text").attr("class", "annot annot-sub").attr("x", sahara[0]).attr("y", sahara[1])
    .attr("text-anchor", "end").text("Sahara: second hotspot →");

  const brush = d3.brush()
    .extent([[0, 0], [W, H]])
    .on("end", (event) => {
      if (!event.sourceEvent) return; // programmatic move
      app.set("region", event.selection);
    });
  const brushG = svg.append("g").attr("class", "brush").call(brush);
  brushG.select(".selection").attr("class", "selection");

  // hover: nearest visible point
  let tree = null;
  brushG.select(".overlay")
    .on("mousemove.tip", (event) => {
      if (!tree || app.state.mapMode !== "dots") return app.hideTip();
      const [mx, my] = d3.pointer(event, svg.node());
      const d = tree.find(mx, my, 8);
      if (!d) return app.hideTip();
      app.showTip(
        `<strong>${d.name}</strong>
         <div class="row">Status <b>${d.fall === "Fell" ? "Witnessed fall" : "Found"}</b></div>
         <div class="row">Class <b>${d.class}</b></div>
         <div class="row">Mass <b>${fmt.mass(d.mass)}</b></div>
         <div class="row">Year <b>${d.year ?? "unknown"}</b></div>
         <div class="row">Location <b>${d.lat.toFixed(1)}°, ${d.lon.toFixed(1)}°</b></div>`,
        event
      );
    })
    .on("mouseleave.tip", () => app.hideTip());

  const radius = (d) => (d.mass > 0 ? 0.9 + Math.max(0, Math.log10(d.mass)) * 0.55 : 1);
  const hexbin = d3.hexbin().x((d) => d.px).y((d) => d.py).radius(7).extent([[0, 0], [W, H]]);

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const scale = (rect.width / W) * dpr;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function update() {
    resizeCanvas();
    const c = (n) => app.color(n);
    const fell = c("--fell"), found = c("--found");

    ctx.clearRect(0, 0, W, H);
    ctx.beginPath(); geoPath.context(ctx)({ type: "Sphere" });
    ctx.fillStyle = c("--ocean"); ctx.fill();
    ctx.beginPath(); geoPath.context(ctx)(land);
    ctx.fillStyle = c("--land"); ctx.fill();
    ctx.beginPath(); geoPath.context(ctx)(borders);
    ctx.strokeStyle = c("--land-stroke"); ctx.lineWidth = 0.6; ctx.stroke();

    const visible = app.filtered("region");
    const inRegion = (d) => {
      const r = app.state.region;
      if (!r) return true;
      return d.px >= r[0][0] && d.px <= r[1][0] && d.py >= r[0][1] && d.py <= r[1][1];
    };

    if (app.state.mapMode === "hex") {
      const bins = hexbin(visible);
      const max = d3.max(bins, (b) => b.length) || 1;
      const col = d3.scaleSequentialLog([1, max], d3.interpolateLab(c("--dens-lo"), c("--dens-hi")));
      for (const b of bins) {
        ctx.beginPath();
        const path = new Path2D(`M${b.x},${b.y}${hexbin.hexagon()}`);
        ctx.globalAlpha = b.some(inRegion) ? 1 : 0.3;
        ctx.fillStyle = col(b.length);
        ctx.fill(path);
      }
      ctx.globalAlpha = 1;
      tree = null;
    } else {
      // finds first (rings), then falls (filled) on top; big before small so small stay visible
      const finds = visible.filter((d) => d.fall === "Found").sort((a, b) => (b.mass || 0) - (a.mass || 0));
      const falls = visible.filter((d) => d.fall === "Fell").sort((a, b) => (b.mass || 0) - (a.mass || 0));
      ctx.lineWidth = 0.8;
      for (const d of finds) {
        ctx.globalAlpha = inRegion(d) ? 0.55 : 0.12;
        ctx.strokeStyle = found;
        ctx.beginPath(); ctx.arc(d.px, d.py, radius(d), 0, 2 * Math.PI); ctx.stroke();
      }
      for (const d of falls) {
        ctx.globalAlpha = inRegion(d) ? 0.9 : 0.2;
        ctx.fillStyle = fell;
        ctx.beginPath(); ctx.arc(d.px, d.py, radius(d), 0, 2 * Math.PI); ctx.fill();
        ctx.strokeStyle = c("--surface-1"); ctx.lineWidth = 0.5; ctx.stroke(); ctx.lineWidth = 0.8;
      }
      ctx.globalAlpha = 1;
      tree = d3.quadtree(visible, (d) => d.px, (d) => d.py);
    }

    // keep the brush in sync with state (reset buttons, presets)
    const cur = d3.brushSelection(brushG.node());
    const want = app.state.region;
    if (JSON.stringify(cur) !== JSON.stringify(want)) brushG.call(brush.move, want);
  }

  window.addEventListener("resize", () => update());

  return {
    name: "map",
    update,
    antarcticaBox: () => [[0, yAnt], [W, H]],
    describe(box) {
      if (Math.abs(box[0][1] - yAnt) < 1 && box[1][1] >= H - 1 && box[0][0] <= 1) return "Antarctica";
      const a = projection.invert([(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2]);
      return a ? `Region near ${a[1].toFixed(0)}°, ${a[0].toFixed(0)}°` : "Map region";
    },
  };
}
