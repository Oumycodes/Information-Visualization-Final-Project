// main.js: loads the data, holds the shared state, and redraws every view on change.
// Each view applies every filter except its own, so a brushed view still shows the
// whole distribution with the selection highlighted.

const state = {
  fall: "Both",      // "Both" | "Fell" | "Found"
  region: null,      // [[x0,y0],[x1,y1]] in map coordinates (set by the map brush)
  years: null,       // [y0, y1] inclusive
  cls: null,         // {level: "type"|"group"|"class", name}
  mass: null,        // [log10 lo, log10 hi]
  mapMode: "dots",
};

const app = {
  state,
  data: [],
  views: [],
  tooltip: null,

  // true if d passes every active filter except `except`
  passes(d, except) {
    const s = this.state;
    if (s.fall !== "Both" && d.fall !== s.fall) return false;
    if (except !== "region" && s.region) {
      const [[x0, y0], [x1, y1]] = s.region;
      if (d.px < x0 || d.px > x1 || d.py < y0 || d.py > y1) return false;
    }
    if (except !== "years" && s.years) {
      if (d.year == null || d.year < s.years[0] || d.year > s.years[1]) return false;
    }
    if (except !== "cls" && s.cls) {
      if (d[s.cls.level] !== s.cls.name) return false;
    }
    if (except !== "mass" && s.mass) {
      if (!(d.logMass >= s.mass[0] && d.logMass < s.mass[1])) return false;
    }
    return true;
  },

  filtered(except) {
    return this.data.filter((d) => this.passes(d, except));
  },

  set(key, value) {
    this.state[key] = value;
    this.update();
  },

  update() {
    for (const v of this.views) v.update();
    updateKpis();
    updateChips();
  d3.selectAll("[data-fall]").attr("aria-checked", function () {
      return this.dataset.fall === state.fall;
    });
    d3.selectAll("[data-mapmode]").attr("aria-checked", function () {
      return this.dataset.mapmode === state.mapMode;
    });
  },

  // CSS custom properties, read once per draw so dark mode works
  color(name) {
    return getComputedStyle(document.querySelector(".viz-root")).getPropertyValue(name).trim();
  },

  showTip(html, event) {
    const t = this.tooltip;
    t.innerHTML = html;
    t.hidden = false;
    const pad = 14;
    const { innerWidth: W, innerHeight: H } = window;
    const r = t.getBoundingClientRect();
    let x = event.clientX + pad, y = event.clientY + pad;
    if (x + r.width > W - 8) x = event.clientX - r.width - pad;
    if (y + r.height > H - 8) y = event.clientY - r.height - pad;
    t.style.left = x + "px";
    t.style.top = y + "px";
  },
  hideTip() { this.tooltip.hidden = true; },
};

const fmt = {
  int: d3.format(","),
  pct: d3.format(".0%"),
  mass(g) {
    if (g == null || isNaN(g)) return "unknown";
    if (g >= 1e6) return d3.format(",.3~r")(g / 1e6) + " t";
    if (g >= 1000) return d3.format(",.3~r")(g / 1000) + " kg";
    return d3.format(",.3~r")(g) + " g";
  },
};

function updateKpis() {
  const sel = app.filtered(null);
  const n = sel.length;
  const ant = sel.filter((d) => d.region === "Antarctica").length;
  const fell = sel.filter((d) => d.fall === "Fell").length;
  const med = d3.median(sel.filter((d) => d.mass > 0), (d) => d.mass);
  d3.select("#kpi-n").text(fmt.int(n));
  d3.select("#kpi-ant").text(n ? fmt.pct(ant / n) : "–");
  d3.select("#kpi-fell").text(fmt.int(fell));
  d3.select("#kpi-mass").text(fmt.mass(med));
}

function updateChips() {
  const chips = [];
  if (state.region) chips.push({ key: "region", label: regionLabel(state.region) });
  if (state.years) chips.push({ key: "years", label: `${state.years[0]}–${state.years[1]}` });
  if (state.cls) chips.push({ key: "cls", label: state.cls.name });
  if (state.mass) chips.push({ key: "mass", label: `${fmt.mass(10 ** state.mass[0])} – ${fmt.mass(10 ** state.mass[1])}` });
  d3.select("#active-filters")
    .selectAll("button")
    .data(chips, (d) => d.key)
    .join("button")
    .attr("class", "chip")
    .attr("aria-label", (d) => `Remove filter ${d.label}`)
    .text((d) => d.label)
    .on("click", (e, d) => app.set(d.key, null));
}

function regionLabel(box) {
  const map = app.views.find((v) => v.name === "map");
  return map ? map.describe(box) : "Map region";
}

function preset(name) {
  Object.assign(state, { region: null, years: null, cls: null, mass: null });
  const map = app.views.find((v) => v.name === "map");
  if (name === "antarctica") state.region = map.antarcticaBox();
  if (name === "decades") state.years = [1970, 2000];
  if (name === "iron") state.cls = { level: "type", name: "Iron" };
  app.update();
}

async function init() {
  app.tooltip = document.getElementById("tooltip");
  const [rows, world] = await Promise.all([
    d3.csv("data/meteorites.csv"),
    d3.json("data/countries-110m.json"),
  ]);
  app.data = rows.map((r) => ({
    name: r.name,
    id: +r.id,
    class: r.recclass,
    group: r.group,
    type: r.type,
    mass: r.mass === "" ? null : +r.mass,
    logMass: r.mass === "" || +r.mass <= 0 ? NaN : Math.log10(+r.mass),
    fall: r.fall,
    year: r.year === "" ? null : +r.year,
    lat: +r.lat,
    lon: +r.lon,
    region: r.region,
  }));

  app.views = [
    createMap("#map", app, world),
    createTimeline("#timeline", app),
    createTreemap("#treemap", app),
    createMass("#mass", app),
  ];

  createGlobe("#globe", app, world);

  d3.selectAll("[data-fall]").on("click", function () { app.set("fall", this.dataset.fall); });
  d3.selectAll("[data-mapmode]").on("click", function () { app.set("mapMode", this.dataset.mapmode); });
  d3.selectAll("[data-preset]").on("click", function () { preset(this.dataset.preset); });
  d3.select("#reset").on("click", () => {
    Object.assign(state, { fall: "Both", region: null, years: null, cls: null, mass: null });
    app.update();
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => app.update());

  app.update();
}

init().catch((err) => {
  console.error(err);
  document.querySelector(".grid").insertAdjacentHTML(
    "beforebegin",
    `<p style="color:#dc3c3d">Could not load the data (${err.message}). If you opened index.html directly, serve the folder instead, e.g. <code>python3 -m http.server</code>.</p>`
  );
});
