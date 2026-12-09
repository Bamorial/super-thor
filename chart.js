// Tiny SVG charts: bars, lines and dots over a list of dates.
// Tap or drag sideways on a chart to see the exact values of a day.
const W = 320, H = 130, L = 34, R = 8, T = 8, B = 16;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const isISO = (s) => /^\d{4}-\d\d-\d\d$/.test(s);
const short = (iso) => (isISO(iso) ? `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}` : iso);
const long = (iso) => (isISO(iso) ? `${DOW[new Date(iso + "T12:00Z").getUTCDay()]} ${short(iso)}` : iso);

const REG = new Map(); // chart id → data for the value readout
let nextId = 0;

/** Forget the charts of the previous screen (called before each render). */
export function resetCharts() {
  REG.clear();
}

/**
 * labels: x values (dates)
 * series: [{ type: bar|line|dots, values, name, color | colorFn(v, i), dash, tip(v, i) → text, noTip, hidden (readout only) }]
 * refs: [{ value, color, name }] horizontal lines · fmt: y-axis numbers
 */
export function chart({ labels, series, refs = [], fmt = (v) => String(Math.round(v)) }) {
  const n = labels.length;
  const vals = [];
  for (const s of series) if (!s.hidden) for (const v of s.values) if (v != null && isFinite(v)) vals.push(v);
  if (!vals.length) return `<div class="nodata">No data yet</div>`;
  for (const r of refs) if (isFinite(r.value)) vals.push(r.value);
  const bars = series.some((s) => s.type === "bar");
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (bars) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi === lo) { hi += 1; if (!bars) lo -= 1; }
  const pad = (hi - lo) * 0.08;
  hi += pad;
  if (!bars || lo < 0) lo -= pad;
  const pw = W - L - R, ph = H - T - B;
  const x = (i) => L + ((i + 0.5) * pw) / n;
  const y = (v) => T + ((hi - v) / (hi - lo)) * ph;
  let out = "";
  const ticks = [lo + pad * (bars && lo >= 0 ? 0 : 1), (lo + hi) / 2, hi - pad];
  // a small range can make two labels the same ("-0.1, -0.1"): show more decimals then
  let label = fmt;
  for (let dp = 1; new Set(ticks.map(label)).size < ticks.length && dp <= 3; dp++) label = (v) => v.toFixed(dp);
  for (const v of ticks) {
    out += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${label(v)}</text>`;
  }
  const color = (s, v, i) => (s.colorFn ? s.colorFn(v, i) : s.color);
  for (const s of series) {
    if (s.type === "bar") {
      const bw = Math.max(1, (pw / n) * 0.68);
      s.values.forEach((v, i) => {
        if (v == null || !isFinite(v) || v === 0) return;
        const top = y(Math.max(v, 0)), bot = y(Math.min(v, 0));
        out += `<rect x="${x(i) - bw / 2}" y="${top}" width="${bw}" height="${Math.max(0.8, bot - top)}" fill="${color(s, v, i)}"/>`;
      });
    } else if (s.hidden) {
      continue;
    } else if (s.type === "line") {
      const pts = s.values.map((v, i) => (v == null || !isFinite(v) ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean);
      if (pts.length === 1) out += `<circle cx="${pts[0].split(",")[0]}" cy="${pts[0].split(",")[1]}" r="2.2" fill="${s.color}"/>`;
      else if (pts.length) out += `<polyline points="${pts.join(" ")}" fill="none" stroke="${s.color}" stroke-width="${s.width || 1.8}" ${s.dash ? 'stroke-dasharray="4 3"' : ""} stroke-linejoin="round" stroke-linecap="round"/>`;
    } else if (s.type === "dots") {
      s.values.forEach((v, i) => {
        if (v != null && isFinite(v)) out += `<circle cx="${x(i)}" cy="${y(v)}" r="${s.r || 2}" fill="${color(s, v, i)}"/>`;
      });
    }
  }
  // several target lines: their dashes take turns, so lines at the same height still show every color
  refs.forEach((r, i) => {
    if (!isFinite(r.value)) return;
    const dash = refs.length > 1 ? `stroke-dasharray="4 ${4 * refs.length - 4}" stroke-dashoffset="${-4 * i}"` : `stroke-dasharray="3 3"`;
    out += `<line x1="${L}" x2="${W - R}" y1="${y(r.value)}" y2="${y(r.value)}" stroke="${r.color}" stroke-width="${refs.length > 1 ? 1.4 : 1}" ${dash}/>`;
  });
  const xt = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : n === 2 ? [0, 1] : [0];
  for (const i of xt) out += `<text x="${x(i)}" y="${H - 3}" text-anchor="${i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"}">${short(labels[i])}</text>`;
  const id = ++nextId;
  REG.set(id, { labels, series, refs, fmt, n, x, y, color });
  return `<div class="chart-wrap"><svg class="chart" data-chart="${id}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${out}<g class="cursor"></g></svg><div class="tip"></div></div>`;
}

// ------------------------------------------------------------------ value readout

function show(svg, clientX) {
  const c = REG.get(+svg.dataset.chart);
  if (!c) return;
  const r = svg.getBoundingClientRect();
  const sx = ((clientX - r.left) / r.width) * W;
  const i = Math.max(0, Math.min(c.n - 1, Math.floor(((sx - L) / (W - L - R)) * c.n)));
  const cx = c.x(i);
  let g = `<line x1="${cx}" x2="${cx}" y1="${T}" y2="${H - B}" class="cur"/>`;
  let rows = "";
  const seen = new Set();
  for (const s of c.series) {
    const v = s.values[i];
    if (v == null || !isFinite(v)) continue;
    const col = c.color(s, v, i);
    if (s.type !== "bar" && !s.hidden) g += `<circle cx="${cx}" cy="${c.y(v)}" r="3.5" fill="${col}" class="cur-dot"/>`;
    if (s.noTip || seen.has(s.name)) continue;
    const text = s.tip ? s.tip(v, i) : c.fmt(v);
    if (text == null) continue; // the series has nothing to say about this day
    seen.add(s.name);
    rows += `<div><i style="background:${col}"></i>${s.name ? `<span>${s.name}</span>` : ""}<b>${text}</b></div>`;
  }
  for (const ref of c.refs) if (ref.name && isFinite(ref.value)) rows += `<div><i style="background:${ref.color}"></i><span>${ref.name}</span><b>${c.fmt(ref.value)}</b></div>`;
  if (!seen.size) rows = `<div class="none">no data</div>` + rows;
  svg.querySelector(".cursor").innerHTML = g;
  const tip = svg.parentElement.querySelector(".tip");
  tip.innerHTML = `<div class="d">${long(c.labels[i])}</div>${rows}`;
  tip.classList.add("on");
  // keep the readout beside the cursor, never off the edge
  const px = (cx / W) * r.width;
  const tw = tip.offsetWidth;
  tip.style.left = `${Math.max(0, Math.min(r.width - tw, px < r.width / 2 ? px + 10 : px - tw - 10))}px`;
}

function hideAll() {
  for (const t of document.querySelectorAll(".chart-wrap .tip.on")) t.classList.remove("on");
  for (const g of document.querySelectorAll("svg.chart .cursor")) g.innerHTML = "";
}

let active = null;
export function bindCharts() {
  document.addEventListener("pointerdown", (e) => {
    const svg = e.target.closest?.("svg.chart");
    if (!svg) {
      if (!e.target.closest?.(".chart-wrap")) hideAll();
      return;
    }
    hideAll();
    active = svg;
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {}
    show(svg, e.clientX);
  });
  document.addEventListener("pointermove", (e) => {
    if (active) return show(active, e.clientX);
    if (e.pointerType === "mouse") {
      const svg = e.target.closest?.("svg.chart");
      if (svg) show(svg, e.clientX);
    }
  });
  const end = () => (active = null);
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end); // the page started scrolling: leave the readout where it is
}
