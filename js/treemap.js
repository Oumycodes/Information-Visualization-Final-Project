// treemap.js: view C, Type -> Group -> Class. Area = count, shade = share of witnessed falls.
// Click a class cell or a group header to filter; click the selection again to clear it.

function createTreemap(selector, app) {
  const W = 560, H = 360;
  const root = d3.select(selector);
  const svg = root.append("svg")
    .attr("viewBox", `0 0 ${W} ${H}`)
    .attr("role", "img")
    .attr("aria-label", "Treemap of meteorite classes; ordinary H and L chondrites dominate");
  const cellsG = svg.append("g");
  const headG = svg.append("g");

  d3.select("#tree-legend").html(
    `<span>Share witnessed falls: 0%</span><span class="bar"></span><span>100% (square-root scale, midpoint 25%)</span>`
  );

  function toggle(level, name) {
    const c = app.state.cls;
    app.set("cls", c && c.level === level && c.name === name ? null : { level, name });
  }

  function update() {
    const rows = app.filtered("cls");
    const nested = d3.rollup(rows, (v) => ({ n: v.length, fell: v.filter((d) => d.fall === "Fell").length }),
      (d) => d.type, (d) => d.group, (d) => d.class);

    const hier = d3.hierarchy([null, nested],([, v]) => (v instanceof Map ? Array.from(v) : null))
      .sum(([, v]) => (v instanceof Map ? 0 : v.n))
      .sort((a, b) => b.value - a.value);
    hier.each((n) => {
      n.name = n.depth === 0 ? "All" : n.data[0];
      n.fell = n.leaves().reduce((s, l) => s + (l.data[1].fell || 0), 0);
    });

    const side = (n) => (n.depth === 1 ? 2 : 0);
    d3.treemap().size([W, H]).paddingInner(1)
      .paddingTop((n) => (n.depth === 0 ? 0 : n.x1 - n.x0 > 60 && n.y1 - n.y0 > 40 ? 15 : side(n)))
      .paddingRight(side).paddingBottom(side).paddingLeft(side)
      .round(true)(hier);

    // sqrt scale: most classes have only a few % falls, so a linear ramp would look flat
    const col = d3.scaleSequentialSqrt([0, 1], d3.interpolateLab(app.color("--ramp-lo"), app.color("--ramp-hi")));
    const sel = app.state.cls;
    const isSel = (n) => !sel || n.ancestors().some((a) => a.depth === { type: 1, group: 2, class: 3 }[sel.level] && a.name === sel.name);

    const leaves = hier.leaves();
    cellsG.selectAll("rect.tm-cell")
      .data(leaves, (d) => d.ancestors().map((a) => a.name).join("/"))
      .join("rect")
      .attr("class", "tm-cell")
      .attr("x", (d) => d.x0).attr("y", (d) => d.y0)
      .attr("width", (d) => Math.max(0, d.x1 - d.x0)).attr("height", (d) => Math.max(0, d.y1 - d.y0))
      .attr("fill", (d) => col(d.fell / d.value))
      .attr("opacity", (d) => (isSel(d) ? 1 : 0.3))
      .on("click", (e, d) => toggle("class", d.name))
      .on("mousemove", (e, d) => tip(e, d))
      .on("mouseleave", () => app.hideTip());

    cellsG.selectAll("text.tm-label")
      .data(leaves.filter((d) => d.x1 - d.x0 > 34 && d.y1 - d.y0 > 16), (d) => d.ancestors().map((a) => a.name).join("/"))
      .join("text")
      .attr("class", (d) => "tm-label" + (d.fell / d.value > 0.55 ? " dark" : ""))
      .attr("x", (d) => d.x0 + 4).attr("y", (d) => d.y0 + 13)
      .attr("opacity", (d) => (isSel(d) ? 1 : 0.4))
      .text((d) => d.name);

    // headers for types and groups (only where the layout gave them a header band)
    const heads = hier.descendants().filter((n) => (n.depth === 1 || n.depth === 2) && n.children && n.children[0].y0 - n.y0 >= 14);
    const hg = headG.selectAll("g.tm-head").data(heads, (d) => d.depth + d.name).join((enter) => {
      const e = enter.append("g").attr("class", "tm-head");
      e.append("rect").attr("class", "tm-grouphit");
      e.append("text").attr("class", "tm-header");
      return e;
    });
    hg.select("rect")
      .attr("x", (d) => d.x0).attr("y", (d) => d.y0).attr("width", (d) => d.x1 - d.x0).attr("height", 14)
      .on("click", (e, d) => toggle(d.depth === 1 ? "type" : "group", d.name))
      .on("mousemove", (e, d) => tip(e, d))
      .on("mouseleave", () => app.hideTip());
    hg.select("text")
      .attr("x", (d) => d.x0 + 3).attr("y", (d) => d.y0 + 11)
      .attr("opacity", (d) => (isSel(d) ? 1 : 0.5))
      .text((d) => {
        const w = d.x1 - d.x0;
        const label = (d.depth === 1 ? d.name.toUpperCase() : d.name) + ` · ${fmt.int(d.value)}`;
        return label.length * 6 < w ? label : d.name.length * 6 < w ? d.name : "";
      });

    // outline the selection
    const selNode = sel && hier.descendants().find((n) => n.depth === { type: 1, group: 2, class: 3 }[sel.level] && n.name === sel.name);
    cellsG.selectAll("rect.tm-sel").data(selNode ? [selNode] : []).join("rect")
      .attr("class", "tm-sel tm-selected").attr("fill", "none").attr("pointer-events", "none")
      .attr("x", (d) => d.x0).attr("y", (d) => d.y0)
      .attr("width", (d) => d.x1 - d.x0).attr("height", (d) => d.y1 - d.y0);
  }

  function tip(event, d) {
    const path = d.ancestors().reverse().slice(1).map((a) => a.name).join(" › ");
    app.showTip(
      `<strong>${d.name}</strong>
       <div class="row" style="display:block">${path}</div>
       <div class="row">Meteorites <b>${fmt.int(d.value)}</b></div>
       <div class="row">Witnessed falls <b>${fmt.int(d.fell)} (${d3.format(".1%")(d.fell / d.value)})</b></div>`,
      event
    );
  }

  return { name: "treemap", update };
}
