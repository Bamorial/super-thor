// Tiny SVG charts: bars, lines and dots over a list of dates.
const W = 320, H = 130, L = 34, R = 8, T = 8, B = 16;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso) => (/^\d{4}-\d\d-\d\d$/.test(iso) ? `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}` : iso);

/**
 * labels: x values (dates) · series: [{ type: bar|line|dots, values, color | colorFn(v, i), dash, width }]
 * refs: [{ value, color, label }] horizontal lines · fmt: y-axis numbers
 */
export function chart({ labels, series, refs = [], fmt = (v) => String(Math.round(v)) }) {
  const n = labels.length;
  const vals = [];
  for (const s of series) for (const v of s.values) if (v != null && isFinite(v)) vals.push(v);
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
  for (const v of [lo + pad * (bars && lo >= 0 ? 0 : 1), (lo + hi) / 2, hi - pad]) {
    out += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${fmt(v)}</text>`;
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
    } else if (s.type === "line") {
      const pts = s.values.map((v, i) => (v == null || !isFinite(v) ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean);
      if (pts.length === 1) out += `<circle cx="${pts[0].split(",")[0]}" cy="${pts[0].split(",")[1]}" r="2.2" fill="${s.color}"/>`;
      else if (pts.length) out += `<polyline points="${pts.join(" ")}" fill="none" stroke="${s.color}" stroke-width="${s.width || 1.8}" ${s.dash ? 'stroke-dasharray="4 3"' : ""} stroke-linejoin="round" stroke-linecap="round"/>`;
    } else {
      s.values.forEach((v, i) => {
        if (v != null && isFinite(v)) out += `<circle cx="${x(i)}" cy="${y(v)}" r="${s.r || 2}" fill="${color(s, v, i)}"/>`;
      });
    }
  }
  for (const r of refs) {
    if (!isFinite(r.value)) continue;
    out += `<line x1="${L}" x2="${W - R}" y1="${y(r.value)}" y2="${y(r.value)}" stroke="${r.color}" stroke-width="1" stroke-dasharray="3 3"/>`;
  }
  const ticks = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : n === 2 ? [0, 1] : [0];
  for (const i of ticks) out += `<text x="${x(i)}" y="${H - 3}" text-anchor="${i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"}">${short(labels[i])}</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${out}</svg>`;
}
