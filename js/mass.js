// mass.js: view D, mass distribution on a log scale.
// Bars show the percentage of falls and of finds in each half-decade of mass, so the two shapes
// can be compared even though finds outnumber falls about 30 to 1. Brush to filter a mass range.

function createMass(selector, app) {
  const W = 620, H = 300;
  const m = { top: 28, right: 14, bottom: 34, left: 40 };
  const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
  const LO = -1, HI = 8, STEP = 0.5;
  const edges = d3.range(LO, HI + STEP / 2, STEP);

  const svg = d3.select(selector).append("svg")
    .attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "img")
    .attr("aria-label", "Mass distribution of witnessed falls and finds on a log scale; finds are much smaller");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  const x = d3.scaleLinear().domain([LO, HI]).range([0, iw]);
  const y = d3.scaleLinear().range([ih, 0]);

  const gridG = g.append("g").attr("class", "gridline");
  const barsG = g.append("g");
  const medG = g.append("g");
  const tickVals = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8];
  const tickLabel = { "-1": "0.1 g", 0: "1 g", 1: "10 g", 2: "100 g", 3: "1 kg", 4: "10 kg", 5: "100 kg", 6: "1 t", 7: "10 t", 8: "100 t" };
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`)
    .call(d3.axisBottom(x).tickValues(tickVals).tickFormat((v) => tickLabel[v]).tickSizeOuter(0));
  const yAxisG = g.append("g").attr("class", "axis");
  g.append("text").attr("class", "axis-label").attr("x", -m.left).attr("y", -14).text("% of falls / % of finds");

  const legend = svg.append("g").attr("class", "legend").attr("transform", `translate(${W - m.right - 170},10)`);
  legend.selectAll("g").data([{ k: "Fell", label: "Fell (witnessed)" }, { k: "Found", label: "Found" }]).join("g")
    .attr("transform", (d, i) => `translate(${i * 105},0)`)
    .call((s) => {
      s.append("rect").attr("width", 10).attr("height", 10).attr("rx", 2).attr("class", (d) => "lg-" + d.k);
      s.append("text").attr("x", 14).attr("y", 9).text((d) => d.label);
    });

  const snap = (v) => Math.round(v / STEP) * STEP;
  const brush = d3.brushX()
    .extent([[0, 0], [iw, ih]])
    .on("end", (event) => {
      if (!event.sourceEvent) return;
      if (!event.selection) return app.set("mass", null);
      let [a, b] = event.selection.map(x.invert).map(snap);
      if (b <= a) b = a + STEP;
      app.set("mass", [a, b]);
    });
  const brushG = g.append("g").attr("class", "brush").call(brush);

  let bins = [];
  brushG.select(".overlay")
    .on("mousemove.tip", (event) => {
      const [mx] = d3.pointer(event, g.node());
      const b = bins.find((b) => x(b.x0) <= mx && mx < x(b.x1));
      if (!b) return app.hideTip();
      app.showTip(
        `<strong>${fmt.mass(10 ** b.x0)} – ${fmt.mass(10 ** b.x1)}</strong>
         <div class="row">Falls <b>${fmt.int(b.Fell)} (${d3.format(".1%")(b.pFell)})</b></div>
         <div class="row">Finds <b>${fmt.int(b.Found)} (${d3.format(".1%")(b.pFound)})</b></div>`,
        event
      );
    })
    .on("mouseleave.tip", () => app.hideTip());

  function update() {
    const fell = app.color("--fell"), found = app.color("--found");
    legend.selectAll(".lg-Fell").attr("fill", fell);
    legend.selectAll(".lg-Found").attr("fill", found);

    const rows = app.filtered("mass").filter((d) => !isNaN(d.logMass));
    const clamp = (v) => Math.min(HI - 1e-9, Math.max(LO, v));
    const tot = { Fell: 0, Found: 0 };
    bins = edges.slice(0, -1).map((x0) => ({ x0, x1: x0 + STEP, Fell: 0, Found: 0 }));
    for (const d of rows) {
      const i = Math.floor((clamp(d.logMass) - LO) / STEP);
      bins[i][d.fall]++;
      tot[d.fall]++;
    }
    for (const b of bins) {
      b.pFell = tot.Fell ? b.Fell / tot.Fell : 0;
      b.pFound = tot.Found ? b.Found / tot.Found : 0;
    }
    const show = app.state.fall === "Both" ? ["Fell", "Found"] : [app.state.fall];
    y.domain([0, d3.max(bins, (b) => Math.max(...show.map((k) => b["p" + k]))) || 0.1]).nice();
    yAxisG.call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(".0%")).tickSizeOuter(0));
    gridG.call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(""));

    const binW = x(STEP) - x(0);
    const sub = (binW - 4) / show.length;
    const sel = app.state.mass;
    const inSel = (b) => !sel || (b.x0 >= sel[0] - 1e-9 && b.x1 <= sel[1] + 1e-9);
    const marks = bins.flatMap((b) => show.map((k, i) => ({ b, k, i, v: b["p" + k] })));

    barsG.selectAll("path").data(marks, (d) => d.b.x0 + d.k).join("path")
      .attr("fill", (d) => (d.k === "Fell" ? fell : found))
      .attr("opacity", (d) => (inSel(d.b) ? 1 : 0.25))
      .attr("d", (d) => {
        const x0 = x(d.b.x0) + 2 + d.i * sub, w = Math.max(1, sub - 1);
        const y0 = y(d.v), h = ih - y0;
        const r = Math.min(3, h, w / 2);
        // rounded data-end, square baseline
        return `M${x0},${ih}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${ih}Z`;
      });

    // medians
    const meds = show.map((k) => ({ k, v: d3.median(rows.filter((d) => d.fall === k), (d) => d.logMass) }))
      .filter((d) => d.v != null);
    const mg = medG.selectAll("g").data(meds, (d) => d.k).join((e) => {
      const s = e.append("g");
      s.append("line").attr("stroke-dasharray", "3 3").attr("stroke-width", 1.5);
      s.append("text").attr("class", "annot");
      return s;
    });
    mg.select("line").attr("x1", (d) => x(d.v)).attr("x2", (d) => x(d.v)).attr("y1", 0).attr("y2", ih)
      .attr("stroke", app.color("--text-primary"));
    mg.select("text")
      .attr("x", (d) => x(d.v) + (d.k === "Fell" ? 5 : -5))
      .attr("text-anchor", (d) => (d.k === "Fell" ? "start" : "end"))
      .attr("y", (d) => (d.k === "Fell" ? 12 : 28))
      .text((d) => `median ${d.k === "Fell" ? "fall" : "find"} ${fmt.mass(10 ** d.v)}`);

    const cur = d3.brushSelection(brushG.node());
    const want = sel ? [x(sel[0]), x(sel[1])] : null;
    if (JSON.stringify(cur) !== JSON.stringify(want)) brushG.call(brush.move, want);
  }

  return { name: "mass", update };
}
