// timeline.js: view B, records per year as two aligned strips that share the year axis:
// finds on top, witnessed falls below, each on its own linear scale. Finds outnumber falls about
// 30 to 1, so one stacked axis would hide the falls, and a log axis would distort stacked bars.
// One brush spans both strips and filters years.

function createTimeline(selector, app) {
  const W = 620, H = 320;
  const m = { top: 26, right: 14, bottom: 30, left: 46 };
  const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
  const GAP = 26;
  const hFound = Math.round((ih - GAP) * 0.62), hFell = ih - GAP - hFound;
  const Y0 = 1800, Y1 = 2013;

  const svg = d3.select(selector).append("svg")
    .attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "img")
    .attr("aria-label", "Meteorite records per year from 1800 to 2013: finds on top, witnessed falls below, each on its own scale");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

  const x = d3.scaleLinear().domain([Y0, Y1 + 1]).range([0, iw]);
  const bw = iw / (Y1 - Y0 + 1);

  const strips = [
    { key: "Found", label: "Finds per year", top: 0, h: hFound, y: d3.scaleLinear().range([hFound, 0]) },
    { key: "Fell", label: "Witnessed falls per year", top: hFound + GAP, h: hFell, y: d3.scaleLinear().range([hFell, 0]) },
  ];
  for (const s of strips) {
    s.g = g.append("g").attr("transform", `translate(0,${s.top})`);
    s.grid = s.g.append("g").attr("class", "gridline");
    s.bars = s.g.append("g");
    s.axis = s.g.append("g").attr("class", "axis");
    s.g.append("g").attr("class", "axis").attr("transform", `translate(0,${s.h})`)
      .call(d3.axisBottom(x).tickValues([]).tickSizeOuter(0));
    s.title = s.g.append("g").attr("class", "legend").attr("transform", "translate(0,-8)");
    s.title.append("rect").attr("width", 10).attr("height", 10).attr("rx", 2).attr("y", -9);
    s.title.append("text").attr("x", 14).text(s.label);
    s.note = s.g.append("text").attr("class", "annot annot-sub");
  }
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(8).tickSizeOuter(0));
  const early = g.append("text").attr("class", "axis-label").attr("x", iw).attr("y", -16).attr("text-anchor", "end");

  const brush = d3.brushX()
    .extent([[0, 0], [iw, ih]])
    .on("end", (event) => {
      if (!event.sourceEvent) return;
      if (!event.selection) return app.set("years", null);
      const [a, b] = event.selection.map(x.invert);
      app.set("years", [Math.round(a), Math.max(Math.round(a), Math.round(b) - 1)]);
    });
  const brushG = g.append("g").attr("class", "brush").call(brush);

  let byYear = new Map();
  brushG.select(".overlay")
    .on("mousemove.tip", (event) => {
      const [mx] = d3.pointer(event, g.node());
      const yr = Math.floor(x.invert(mx));
      const v = byYear.get(yr) || { Fell: 0, Found: 0 };
      app.showTip(
        `<strong>${yr}</strong>
         <div class="row">Finds <b>${fmt.int(v.Found)}</b></div>
         <div class="row">Witnessed falls <b>${fmt.int(v.Fell)}</b></div>`,
        event
      );
    })
    .on("mouseleave.tip", () => app.hideTip());

  function update() {
    const colors = { Fell: app.color("--fell"), Found: app.color("--found") };
    const rows = app.filtered("years");
    byYear = new Map();
    let nEarly = 0;
    for (const d of rows) {
      if (d.year == null) continue;
      if (d.year < Y0) { nEarly++; continue; }
      const v = byYear.get(d.year) || { year: d.year, Fell: 0, Found: 0 };
      v[d.fall]++;
      byYear.set(d.year, v);
    }
    const years = Array.from(byYear.values());
    const sel = app.state.years;
    const inSel = (yr) => !sel || (yr >= sel[0] && yr <= sel[1]);

    for (const s of strips) {
      const max = d3.max(years, (v) => v[s.key]) || 0;
      s.y.domain([0, max || 1]).nice();
      const ticks = s.h > 120 ? 4 : 2;
      s.axis.call(d3.axisLeft(s.y).ticks(ticks).tickFormat(d3.format("~s")).tickSizeOuter(0));
      s.grid.call(d3.axisLeft(s.y).ticks(ticks).tickSize(-iw).tickFormat(""));
      s.title.select("rect").attr("fill", colors[s.key]);

      s.bars.selectAll("rect")
        .data(years.filter((v) => v[s.key] > 0), (v) => v.year)
        .join("rect")
        .attr("fill", colors[s.key])
        .attr("x", (v) => x(v.year) + 0.25)
        .attr("width", Math.max(0.5, bw - 0.5))
        .attr("y", (v) => s.y(v[s.key]))
        .attr("height", (v) => s.h - s.y(v[s.key]))
        .attr("opacity", (v) => (inSel(v.year) ? 1 : 0.25));

      // label the peak year, or say why the strip is empty
      const peak = d3.greatest(years, (v) => v[s.key]);
      if (!max) {
        s.note.attr("x", iw / 2).attr("y", s.h / 2 + 4).attr("text-anchor", "middle")
          .text(app.state.fall !== "Both" && app.state.fall !== s.key ? "Hidden by the Fell / Found switch" : "No records match the filters");
      } else if (peak) {
        const px = x(peak.year);
        const right = px > iw - 170;
        s.note.attr("x", right ? px - 6 : px + 6).attr("y", s.y(peak[s.key]) + 10)
          .attr("text-anchor", right ? "end" : "start")
          .text(`${peak.year}: ${fmt.int(peak[s.key])}`);
      }
    }
    early.text(nEarly ? `+${fmt.int(nEarly)} records before 1800 not shown` : "");

    const cur = d3.brushSelection(brushG.node());
    const want = sel ? [x(sel[0]), x(sel[1] + 1)] : null;
    if (JSON.stringify(cur) !== JSON.stringify(want)) brushG.call(brush.move, want);
  }

  return { name: "timeline", update };
}
