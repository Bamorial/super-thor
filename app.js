// thor: food, training, weight and steps. Everything stays on this phone.
import * as C from "./calc.js";
import { S, load, save, flush, uid, backupJSON, restore, resetAll } from "./store.js";
import { chart, resetCharts, bindCharts } from "./chart.js";
import { THEMES, STYLES, applyTheme as setLook, palette } from "./themes.js";
import { CATEGORIES } from "./seed.js";

// ------------------------------------------------------------------ helpers

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return isFinite(n) && n >= 0 ? n : 0;
};
const f0 = (v) => Math.round(v || 0).toLocaleString("en-US");
const f1 = (v) => String(Math.round((v || 0) * 10) / 10);
const f2 = (v) => (Math.round((v || 0) * 100) / 100).toFixed(2);
const sgn = (v, s) => (v > 0 ? "+" : v < 0 ? "−" : "") + s;
const val = (id) => $(id)?.value ?? "";
const hm = () => new Date().toTimeString().slice(0, 5);
const col = (k) => palette()[k];
const applyTheme = (key) => setLook(key, S.style);
const STEPS_SHORTCUT = "https://www.icloud.com/shortcuts/717648c17b7e4e13b84694723ba85bb7";
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function dateLabel(d) {
  const t = C.localISO();
  if (d === t) return "Today";
  if (d === C.addDays(t, -1)) return "Yesterday";
  return new Date(d + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

let toastTimer = null;
function toast(msg, ms = 2400) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), ms);
}

// ------------------------------------------------------------------ app state

let view = "today";
let date = C.localISO();
let range = 30;
let strengthEx = null;
let foodQuery = "";
let foodTab = "foods";
let foodCat = "all";
let trainTab = "workouts";

// derived data, rebuilt after every change
let memo = {};
const once = (k, fn) => (k in memo ? memo[k] : (memo[k] = fn()));
function changed() {
  memo = {};
  save();
  render();
}

const exById = () => once("ex", () => Object.fromEntries(S.exercises.map((e) => [e.id, e])));
const foodById = () => once("food", () => Object.fromEntries(S.foods.map((f) => [f.id, f])));
const weightsAsc = () => once("w", () => [...S.weights].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)));
const trendAsc = () => once("trend", () => C.weightTrend(weightsAsc()));

function lastBefore(list, d, key) {
  let v = null;
  for (const x of list) {
    if (x.date <= d) v = x[key];
    else break;
  }
  return v;
}
const weightAt = (d) => lastBefore(weightsAsc(), d, "kg") ?? weightsAsc()[0]?.kg ?? C.DEFAULT_KG;
const trendAt = (d) => lastBefore(trendAsc(), d, "trend");

const foodByDay = () =>
  once("fbd", () => {
    const m = {};
    for (const e of S.log) {
      const t = (m[e.date] ||= { kcal: 0, protein: 0, carbs: 0, fat: 0, alcohol: 0, n: 0 });
      t.kcal += e.kcal; t.protein += e.protein; t.carbs += e.carbs; t.fat += e.fat; t.alcohol += e.alcohol || 0; t.n++;
    }
    return m;
  });
const sessionsByDay = () =>
  once("sbd", () => {
    const m = {};
    for (const s of S.sessions) (m[s.date] ||= []).push(s);
    return m;
  });
const sessionKcal = (s) => C.sessionKcal(s, exById(), weightAt(s.date));

/** Everything about one day: eaten, burned and the balance. */
function day(d) {
  return once("day" + d, () => {
    const kg = weightAt(d);
    const eat = foodByDay()[d] || { kcal: 0, protein: 0, carbs: 0, fat: 0, alcohol: 0, n: 0 };
    const rest = C.bmr(S.profile, kg) * (S.profile.activity || 1.2);
    const steps = S.steps[d] || 0;
    const stepK = C.stepsKcal(steps, kg);
    const train = (sessionsByDay()[d] || []).reduce((s, x) => s + sessionKcal(x), 0);
    const burn = rest + stepK + train;
    const logged = eat.n > 0 && !S.partial[d];
    return { d, kg, eat, rest, steps, stepK, train, burn, balance: eat.kcal - burn, logged, complete: logged && eat.kcal >= burn * 0.5 };
  });
}

/** "estimated", "learning" or "corrected", plus a short note for Stats. */
function burnStatus(c) {
  if (!c.measured) {
    const L = C.LEARN;
    return { word: "estimated", note: `Learning your real burn: ${Math.min(c.learn.days, L.days)} of ${L.days} full days logged, weigh-ins over ${Math.min(c.learn.span, L.span)} of ${L.span} days. Until then thor uses formulas. Early weight loss is mostly water, so it waits.` };
  }
  const o = Math.round(c.offset);
  return { word: o ? `corrected ${o > 0 ? "+" : "−"}${Math.abs(o)}` : "confirmed", note: `From your intake and smoothed weight (${sgn(c.measured.kgPerWeek, f2(Math.abs(c.measured.kgPerWeek)))} kg/week over ${c.measured.span} days). The correction grows slowly and is capped at ±${C.LEARN.maxKcal} kcal a day.` };
}

/** Maintenance (measured from your data when possible) and today's targets. */
function coach() {
  return once("coach", () => {
    const today = C.localISO();
    const y = C.addDays(today, -1);
    const win = C.daysBack(y, C.LEARN.full);
    const ws = weightsAsc().filter((w) => w.date >= win[0] && w.date <= y);
    const measured = C.measuredMaintenance(win.map((d) => ({ date: d, kcal: day(d).eat.kcal, complete: day(d).complete })), ws);
    const learn = { days: win.filter((d) => day(d).complete).length, span: ws.length ? C.dayNum(ws.at(-1).date) - C.dayNum(ws[0].date) : 0 };
    // Each day's goal = what you burned that day (resting + that day's steps + workouts) − your deficit.
    // Once maintenance is measured, the resting part is corrected by the difference between
    // what you really burned and what the formulas said over those weeks.
    const offset = C.burnCorrection(measured, C.mean(win.filter((d) => day(d).complete).map((d) => day(d).burn)));
    const kg = trendAsc().at(-1)?.trend ?? weightAt(today);
    const rest = day(today).rest + offset;
    const goalFor = (burn) => C.targetKcal(burn + offset, kg, S.goal.phase, S.goal.rate, S.profile.sex);
    return { measured, learn, offset, rest, kg, goalFor, target: goalFor(day(today).rest), protein: (S.goal.protein || 1.8) * kg };
  });
}

/** Target weight for the current goal (lose / gain): progress and time left. Null when none is set. */
function target() {
  return once("target", () => {
    const g = S.goal;
    const t = g.targets?.[g.phase];
    if (g.phase === "maintain" || !t?.kg) return null;
    const now = coach().kg;
    // your real pace: the straight line through the last 4 weeks of weigh-ins
    const since = C.addDays(C.localISO(), -28);
    const ws = weightsAsc().filter((w) => w.date >= since);
    const span = ws.length ? C.dayNum(ws.at(-1).date) - C.dayNum(ws[0].date) : 0;
    const pace = ws.length >= 3 && span >= 10 ? C.slope(ws.map((w) => [C.dayNum(w.date), w.kg])) * 7 : null;
    const start = t.start || now;
    const p = C.goalProgress({ phase: g.phase, startKg: start, targetKg: t.kg, nowKg: now, planPct: g.rate, paceKgWeek: pace });
    const planKgWeek = ((g.phase === "cut" ? -1 : 1) * Math.min(g.rate, C.PHASES[g.phase].max) * now) / 100;
    return { ...p, kg: t.kg, start, startDate: t.date, now, pace, planKgWeek };
  });
}
const etaDate = (weeks) => {
  const d = new Date(C.addDays(C.localISO(), Math.round(weeks * 7)) + "T12:00");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(weeks > 45 ? { year: "numeric" } : {}) });
};
const weeksText = (w) => (w < 1.5 ? `${Math.max(1, Math.round(w * 7))} days` : `${Math.round(w)} weeks`);

/** The target card: progress bar, kg left, and when you get there at your plan and at your real pace. */
function targetCard() {
  const g = S.goal;
  if (g.phase === "maintain") return "";
  const t = target();
  if (!t) return sec("accent", "Target", "", `<div class="sec-b small muted">Set a target weight to see your progress and when you'll get there. <button class="link" data-a="nav" data-v="settings">Set target ›</button></div>`);
  const kgw = (v) => `${sgn(v, f2(Math.abs(v)))} kg/wk`;
  const eta = (w) => `${weeksText(w)} · ${etaDate(w)}`;
  const pace = t.done ? "" : t.pace == null ? `<div class="kv"><span>Real pace</span><span class="muted">needs more weigh-ins</span></div>`
    : `<div class="kv"><span>Real pace <span class="muted">${kgw(t.pace)}</span></span><span>${t.weeksPace == null ? `<span class="muted">not getting closer</span>` : eta(t.weeksPace)}</span></div>`;
  return sec("accent", "Target", `${f0(t.pct)}%`, `<div class="sec-b">
    <div class="bar target-bar"><i style="width:${t.pct}%;background:var(--accent)"></i></div>
    <div class="kv"><span>Start${t.startDate ? ` <span class="muted">${dateLabel(t.startDate)}</span>` : ""}</span><span>${f1(t.start)} kg</span></div>
    <div class="kv"><span>Now</span><span>${f1(t.now)} kg</span></div>
    <div class="kv"><span>Target</span><span>${f1(t.kg)} kg</span></div>
    <div class="kv total"><span>${t.done ? "Target reached" : "Left"}</span><span>${t.done ? "" : `${f1(t.left)} kg`}</span></div>
    ${t.done ? "" : `<div class="kv"><span>Plan <span class="muted">${kgw(t.planKgWeek)}</span></span><span>${t.weeksPlan == null ? "–" : eta(t.weeksPlan)}</span></div>`}
    ${pace}${info("target")}</div>`);
}

// ------------------------------------------------------------------ install
// In a browser tab the data can be cleared with the browser's data, so ask people to add thor
// to the home screen. The installed app has its own storage: browser data doesn't move over.
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let installEvent = null, installLater = false;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; if (view === "today" && S.log) render(); }); // S.log: only once the data is loaded
function installBox() {
  if (installed() || installLater) return "";
  const has = S.log?.length || S.weights?.length || S.sessions?.length;
  const how = installEvent ? `<button class="btn primary" data-a="install">Install thor</button>`
    : isIOS() ? `<ol class="small"><li>Tap <b>Share</b> (the square with the arrow) in Safari.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open thor from your home screen.</li></ol>`
    : `<div class="small">Use your browser's menu: <b>Install app</b> or <b>Add to home screen</b>. Then open thor from the new icon.</div>`;
  return `<div class="card install-box"><b>Install thor to keep your data safe</b>
    <div class="small muted" style="margin:4px 0 8px">You're using thor in a browser tab. Clearing browser data would delete everything. Installed, it works like a normal app.</div>
    ${how}
    ${has ? `<div class="tiny muted" style="margin-top:8px">The installed app starts empty. To keep what you logged here: ⚙ → Save backup, then Restore it in the installed app.</div>` : ""}
    <button class="link" data-a="installLater" style="margin-top:8px">Not now</button></div>`;
}

/** Grams of protein, fat and carbs to aim for on a day with this kcal goal. */
const macroGoal = (kcal) => C.macroTargets(kcal, coach().protein, S.goal.fatPct ?? 25);

/** A day's goal: the resting goal plus that day's steps and workouts. */
function dayGoal(d) {
  const c = coach(), x = day(d);
  const goal = c.goalFor(x.burn);
  return { goal, base: c.goalFor(x.rest), active: goal - c.goalFor(x.rest) };
}

/** kg the energy balance should have cost over n days ending at `end` (logged days only). */
function balanceKg(end, n) {
  const days = C.daysBack(end, n).map(day).filter((x) => x.logged);
  return { kg: -days.reduce((s, x) => s + x.balance, 0) / C.KCAL_PER_KG, days: days.length };
}

function lastSets(exId, skipId) {
  const list = [...S.sessions].filter((s) => s.id !== skipId).sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const s of list) for (const it of s.items) if (it.exId === exId && it.sets.length) return it.sets;
  return null;
}

const needsBackup = () => S.log.length + S.weights.length + S.sessions.length >= 5 && (!S.lastBackup || C.dayNum(C.localISO()) - C.dayNum(S.lastBackup) >= 7);
const amountText = (e) => `${f1(e.amount)} ${e.unit === "pc" ? (e.mealId ? (e.amount === 1 ? "portion" : "portions") : e.amount === 1 ? "pc" : "pcs") : e.unit}`;
function focusLastIngredient() {
  const ins = $("sheet").querySelectorAll("[data-in=mdAmt]");
  const last = ins[ins.length - 1];
  if (last) {
    last.focus();
    last.select();
  }
}

// ------------------------------------------------------------------ rendering

const INFO = {
  weight: "Dots: what the scale said (real, but water and food swing it up to 1–2 kg a day). Solid line: smoothed weight, an average of your recent weigh-ins (a weigh-in counts half as much a week later), so it shows your real direction. It stops at your last weigh-in. Dashed line: predicted from the calories you logged since then, not measured. Weigh in to replace it.",
  inout: "Bars: what you ate. Line: what you burned (resting + steps + training). Bars below the line mean a deficit.",
  balance: "Eaten minus burned for each day. Green below zero = deficit (losing). Red above zero = surplus (gaining). Days you didn't log, or marked as partial, are left out.",
  change: "Dashed: the change your logged calories predict (7700 kcal ≈ 1 kg; below zero = losing). Partial days are left out. Solid: how your smoothed weight (from the scale) really moved since the start of the period. If they drift apart, your logging or the burn estimate is off. The measured maintenance corrects for that.",
  macros: "Grams eaten per day (days you didn't log are left out). Dashed lines in the same colors are your targets: protein from your body weight (g per kg), fat as a share of your calories, and carbs fill the rest of your calorie goal. The targets use your average daily goal in this period, steps and workouts included. Each day's own targets are on Today.",
  protein: "Protein per day. The dashed line is your target (g per kg of body weight). Hitting it most days keeps your muscle while you lose fat.",
  alcohol: "Grams of pure alcohol per day. 10 g = 1 standard drink. Red bars are heavy days (60 g or more). Alcohol has 7 kcal per gram and is counted in your calories.",
  steps: "Steps per day. Dashed line: your average for the period. Each 1000 steps adds about 0.5 kcal per kg of body weight to your burn.",
  training: "kcal burned by workouts, from your body weight with the sets, reps and minutes you logged.",
  target: "Now is your smoothed weight, not a single weigh-in. Progress = how much of the way from your start weight to your target you've covered, using your smoothed weight (not a single weigh-in). Plan: the time left if you lose or gain at your goal rate. Real pace: the time left if you keep moving as fast as your weigh-ins of the last 4 weeks show.",
  strength: "Your best set in each workout. Weights: estimated 1-rep max, kg × (1 + reps / 30). Bodyweight: most reps. Cardio: longest time. A rising line means you're getting stronger.",
};
const info = (k) => `<details class="info"><summary>ⓘ</summary><p>${INFO[k]}</p></details>`;

function chartBox(title, head, svg, legend, infoKey) {
  return `<div class="chart-box"><div class="head"><span class="t">${title}</span><b>${head}</b></div>${svg}
    ${legend ? `<div class="legend">${legend.map(([c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}</div>` : ""}${infoKey ? info(infoKey) : ""}</div>`;
}

function render() {
  resetCharts();
  for (const b of document.querySelectorAll("nav button")) b.classList.toggle("on", b.dataset.v === view);
  const t = C.localISO();
  $("date").innerHTML = weekStrip(t);
  $("main").innerHTML = VIEWS[view]();
  $("main").className = view === "food" && foodTab === "foods" ? "searching" : "";
}

// ------------------------------------------------------------------ day picker
// The header is the week of the chosen day: tap a day to pick it, swipe the page sideways for
// the day before or after, swipe the week for the week before or after.
const DOW1 = ["S", "M", "T", "W", "T", "F", "S"];
function weekStrip(t) {
  const start = weekStart(date);
  let cells = "";
  for (let i = 0; i < 7; i++) {
    const d = C.addDays(start, i), dt = new Date(d + "T12:00Z"), future = d > t;
    const logged = !future && (foodByDay()[d]?.n || 0) > 0;
    cells += `<button class="wd${d === date ? " on" : ""}${d === t ? " now" : ""}" ${future ? "disabled" : `data-a="pickDay" data-v="${d}"`} aria-label="${dateLabel(d)}">
      <small>${DOW1[dt.getUTCDay()]}</small><b>${dt.getUTCDate()}</b><i class="${logged ? "on" : ""}"></i></button>`;
  }
  const month = new Date(date + "T12:00").toLocaleDateString("en-GB", { month: "short" });
  return `<span class="wk-m">${month}</span><div class="wk">${cells}</div>${date !== t ? `<button class="wk-t" data-a="goToday">Today</button>` : ""}`;
}
function moveDate(days, dir) {
  const t = C.localISO();
  const next = C.addDays(date, days) > t ? t : C.addDays(date, days);
  if (next === date) return;
  date = next;
  changed();
  const m = $("main");
  m.classList.remove("slide-l", "slide-r");
  void m.offsetWidth; // restart the animation
  m.classList.add(dir > 0 ? "slide-l" : "slide-r");
}
// swipe: only clear sideways swipes, and not on charts, inputs or lists that scroll sideways
let swipe = null;
const NO_SWIPE = "svg.chart, input, textarea, select, .chips, .tabs, .styles, .themes, .sheet, .seg";
document.addEventListener("touchstart", (e) => {
  const inHeader = e.target.closest?.("header#top");
  const inMain = e.target.closest?.("main");
  if (e.touches.length !== 1 || (!inHeader && !inMain) || e.target.closest?.(NO_SWIPE) || !DATED.has(view)) return (swipe = null);
  swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), week: !!inHeader };
}, { passive: true });
document.addEventListener("touchend", (e) => {
  if (!swipe) return;
  const p = e.changedTouches[0], dx = p.clientX - swipe.x, dy = p.clientY - swipe.y;
  const s = swipe;
  swipe = null;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - s.t > 700) return;
  const step = s.week ? 7 : 1;
  moveDate(dx > 0 ? -step : step, dx > 0 ? -1 : 1);
}, { passive: true });
const DATED = new Set(["today", "food", "body", "train"]); // views that show the chosen day

function macro(name, g, target, color, eaten) {
  const pct = target ? (g / target) * 100 : eaten > 0 ? ((g * (name === "Fat" ? 9 : 4)) / eaten) * 100 : 0;
  return `<div><small>${name}</small><b>${f0(g)}<span class="muted" style="font-weight:400;font-size:13px">${target ? ` / ${f0(target)}` : ""} g</span></b>
    <div class="bar"><i style="width:${Math.min(100, pct)}%;background:var(--${color})"></i></div></div>`;
}

// A section: colored title bar with a summary and an action, then its rows.
const sec = (color, title, right, body, actions = "") =>
  `<section class="sec" style="--sc:var(--${color})"><div class="sec-h"><span class="sec-t">${title}</span><span class="grow"></span>${right ? `<span class="sec-v">${right}</span>` : ""}${actions}</div>${body}</section>`;
const act = (a, label, attrs = "") => `<button class="sec-a" data-a="${a}" ${attrs}>${label}</button>`;
const tabs = (cur, list, action) =>
  `<div class="tabs">${list.map(([k, l, n]) => `<button class="${cur === k ? "on" : ""}" data-a="${action}" data-v="${k}">${l}${n != null ? `<span>${n}</span>` : ""}</button>`).join("")}</div>`;

const KIND_COLOR = { weights: "accent", bodyweight: "p", time: "good" };
const kindBadge = (kind) => `<span class="badge" style="color:var(--${KIND_COLOR[kind]})">${C.KINDS[kind].label}</span>`;

function sessionSummary(s) {
  const ex = exById();
  let sets = 0, kg = 0, reps = 0, min = 0;
  for (const it of s.items) {
    const e = ex[it.exId];
    for (const x of it.sets) {
      sets++;
      if (!e) continue;
      if (e.kind === "weights") kg += (x.kg || 0) * (x.reps || 0);
      else if (e.kind === "bodyweight") reps += x.reps || 0;
      else min += x.min || 0;
    }
  }
  return [plural(sets, "set"), kg ? `${f0(kg)} kg lifted` : "", reps ? `${f0(reps)} reps` : "", min ? `${f0(min)} min` : ""].filter(Boolean).join(" · ");
}
const weekStart = (iso) => C.addDays(iso, -((new Date(iso + "T12:00Z").getUTCDay() + 6) % 7));
function ago(iso) {
  const n = C.dayNum(C.localISO()) - C.dayNum(iso);
  return n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}
function dateBlock(iso) {
  const d = new Date(iso + "T12:00Z");
  return `<div class="dateblock"><b>${d.getUTCDate()}</b><span>${d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</span></div>`;
}

/**
 * Weight chart: weigh-in dots, the trend line up to your last weigh-in, and after that a dashed
 * "expected" line that keeps going with the calorie balance of the days you logged since.
 */
function weightChart(labels, title, right) {
  const ws = weightsAsc();
  const by = Object.fromEntries(ws.map((x) => [x.date, x.kg]));
  const first = ws[0]?.date ?? "9", last = ws.at(-1)?.date ?? "";
  const trend = labels.map((d) => (d >= first && d <= last ? trendAt(d) : null));
  let exp = null, any = false;
  const expected = labels.map((d) => {
    if (!last || d < last) return null;
    if (d === last) return (exp = trendAt(last));
    const x = day(d);
    if (x.logged) exp += x.balance / C.KCAL_PER_KG;
    any = true;
    return exp;
  });
  if (!any && labels.includes(last)) expected.fill(null);
  const series = [
    { type: "dots", name: "scale", values: labels.map((d) => by[d] ?? null), color: col("muted"), tip: (v) => f1(v) + " kg" },
    { type: "line", name: "smoothed", values: trend, color: col("accent"), tip: (v) => f2(v) + " kg" },
    { type: "line", name: "predicted", values: expected, color: col("accent"), dash: true, tip: (v, i) => (labels[i] === last ? null : f2(v) + " kg") },
  ];
  const legend = [[col("muted"), "scale"], [col("accent"), "smoothed weight"]];
  if (expected.some((v) => v != null)) legend.push([col("muted"), "- - predicted from calories"]);
  return chartBox(title, right, chart({ labels, series, fmt: f1 }), legend, "weight");
}

const VIEWS = {
  today() {
    const d = day(date), c = coach();
    const dg = dayGoal(date);
    const left = dg.goal - d.eat.kcal;
    const goalText = dg.active ? `${f0(dg.base)} + ${f0(dg.active)} activity` : `${f0(dg.base)}`;
    let h = installBox();
    if (S.active) h += `<button class="banner" data-a="nav" data-v="train"><span>Workout in progress</span><span>Open ›</span></button>`;
    if (!S.profile.set || !S.weights.length) h += `<button class="banner" data-a="${S.profile.set ? "editWeight" : "nav"}" data-v="settings"><span>${S.profile.set ? "Add your weight" : "Set your age, height and sex"}</span><span>›</span></button>`;
    if (needsBackup()) h += `<button class="banner warn" data-a="backup"><span>Back up your data</span><span>Save file ›</span></button>`;
    const pct = Math.min(100, (d.eat.kcal / dg.goal) * 100);
    if (S.style === "classic")
      h += `<div class="big3"><div><b>${f0(d.eat.kcal)}</b><span>Eaten</span></div><div><b>${f0(d.burn)}</b><span>Burned</span></div>
      <div><b class="${left < 0 ? "bad" : "good"}">${f0(Math.abs(left))}</b><span>${left < 0 ? "Over goal" : "Left"}</span></div></div>
      <div class="bar"><i style="width:${pct}%;background:var(--${left < 0 ? "bad" : "good"})"></i></div>
      <div class="small muted" style="margin:6px 0 12px">Goal ${goalText} kcal · ${C.PHASES[S.goal.phase].label.toLowerCase()}</div>`;
    else
      h += `<div class="hero"><div class="hero-l">${left < 0 ? "kcal over" : "kcal left"}</div><div class="hero-n${left < 0 ? " bad" : ""}">${f0(Math.abs(left))}</div>
      <div class="hero-s">of ${goalText} · ${C.PHASES[S.goal.phase].label.toLowerCase()}</div>
      <div class="bar hero-bar"><i style="width:${pct}%${left < 0 ? ";background:var(--bad)" : ""}"></i></div>
      <div class="hero-3"><span><b>${f0(d.eat.kcal)}</b>eaten</span><span><b>${f0(d.burn)}</b>burned</span><span><b class="${d.balance <= 0 ? "" : "bad"}">${sgn(d.balance, f0(Math.abs(d.balance)))}</b>balance</span></div></div>`;
    const alc = d.eat.alcohol;
    const mg = macroGoal(dg.goal);
    h += `<div class="card"><div class="macros">${macro("Protein", d.eat.protein, mg.protein, "p")}${macro("Carbs", d.eat.carbs, mg.carbs, "c")}${macro("Fat", d.eat.fat, mg.fat, "f")}</div>
      ${alc > 0 ? `<div class="kv total"><span>Alcohol</span><span class="${alc >= C.HEAVY_DAY_G ? "bad" : "warn"}">${f0(alc)} g · ${f1(alc / C.STD_DRINK_G)} drinks · ${f0(alc * 7)} kcal</span></div>` : ""}</div>`;

    const entries = S.log.filter((e) => e.date === date).sort((a, b) => (a.time < b.time ? -1 : 1));
    const rows = entries.length
      ? entries.map((e) => `<button class="item" data-a="editEntry" data-id="${e.id}"><span class="tm">${e.time}</span><div class="grow"><div class="t ellipsis">${esc(e.name)}${e.mealId ? `<span class="badge" style="color:var(--p)">meal</span>` : ""}</div><div class="s">${amountText(e)}<span class="st"> · ${e.time}</span></div></div><div class="k">${f0(e.kcal)}</div></button>`).join("")
      : `<button class="empty" data-a="addFood">Nothing logged. Tap to add food.</button>`;
    h += sec("c", "Food", entries.length ? `${f0(d.eat.kcal)} kcal` : "", rows, (entries.length ? act("togglePartial", S.partial[date] ? "◐ partial" : "● full day") : "") + act("addFood", "+ Add"));

    const ses = sessionsByDay()[date] || [];
    h += sec("good", "Training", ses.length ? `${f0(d.train)} kcal` : "",
      ses.length ? ses.map((s) => `<button class="item" data-a="openSession" data-id="${s.id}"><div class="grow"><div class="t">${esc(s.name)}</div><div class="s">${sessionSummary(s)}</div></div><div class="k">${f0(sessionKcal(s))}</div></button>`).join("") : `<button class="empty" data-a="nav" data-v="train">No workout. Tap to start one.</button>`,
      act("startEmpty", "+ Start"));

    const w = S.weights.find((x) => x.date === date);
    h += sec("accent", "Body", "",
      `<button class="item" data-a="editSteps"><div class="grow"><div class="t">Steps</div><div class="s">${f0(d.stepK)} kcal burned</div></div><div class="k">${d.steps ? f0(d.steps) : "—"}</div></button>
      <button class="item" data-a="editWeight"><div class="grow"><div class="t">Weight</div><div class="s">${trendAt(date) ? `trend ${f1(trendAt(date))} kg` : "used for every calculation"}</div></div><div class="k">${w ? f1(w.kg) + " kg" : "—"}</div></button>`);

    const est = [["Today", balanceKg(date, 1)], ["7 days", balanceKg(date, 7)], ["30 days", balanceKg(date, 30)]];
    h += sec("warn", "Energy", `<span class="${d.balance <= 0 ? "good" : "bad"}">${sgn(d.balance, f0(Math.abs(d.balance)))} kcal</span>`,
      `<div class="sec-b"><div class="kv"><span>Resting (${f0(C.bmr(S.profile, d.kg))} × ${S.profile.activity})</span><span>${f0(d.rest)}</span></div>
      <div class="kv"><span>Steps</span><span>${f0(d.stepK)}</span></div>
      <div class="kv"><span>Training</span><span>${f0(d.train)}</span></div>
      <div class="kv total"><span>Burned</span><span>${f0(d.burn)}</span></div></div>
      <div class="est flat">${est.map(([l, e]) => `<div><span>${l}</span><b class="${e.kg >= 0 ? "good" : "bad"}">${sgn(-e.kg, f2(Math.abs(e.kg)))} kg</b><small>${e.days ? `from ${plural(e.days, "day")}` : "no full days"}</small></div>`).join("")}</div>
      <div class="tiny muted sec-b" style="padding-top:8px">Weight change your calorie balance should cause (7700 kcal ≈ 1 kg).</div>`);
    return h;
  },

  food() {
    let h = tabs(foodTab, [["foods", "Foods", S.foods.length], ["meals", "Meals", S.meals.length]], "foodTab");
    if (foodTab === "meals") {
      h += `<button class="btn primary" data-a="newMeal" style="margin-top:0">+ New meal</button>`;
      h += S.meals.length
        ? `<div class="list" style="margin-top:12px">${[...S.meals].sort((a, b) => a.name.localeCompare(b.name)).map((m) => mealRow(m, "editMeal")).join("")}</div>`
        : `<div class="card small muted" style="margin-top:12px">Cooked something? Add the ingredients you used and thor adds up the kcal. Then log it by portion, or by grams if you weigh the finished food.</div>`;
      return h;
    }
    const used = new Set(S.foods.map((f) => f.cat || "mine"));
    const cats = [["all", "All"], ...(used.has("mine") ? [["mine", "Mine"]] : []), ...CATEGORIES.filter(([k]) => used.has(k))];
    return h + `<div class="search"><div class="inline"><input id="fq" placeholder="Search ${S.foods.length} foods" value="${esc(foodQuery)}" data-in="foodSearch" autocomplete="off"><button class="btn primary" data-a="newFood">+ New</button></div>
      <div class="cats">${cats.map(([k, l]) => `<button class="chip ${foodCat === k ? "on" : ""}" data-a="foodCat" data-v="${k}">${l}</button>`).join("")}</div></div>
      <div class="list" id="food-list">${libraryRows()}</div>
      <div class="tiny muted">Values are per 100 g, per 100 ml or per piece.</div>`;
  },

  train() {
    if (S.active) return workoutView();
    const ex = exById();
    const recs = allRecords();
    let h = `<button class="btn primary" data-a="startEmpty" style="margin-top:0">Start empty workout</button>`;
    h += tabs(trainTab, [["workouts", "Workouts", S.templates.length], ["history", "History", S.sessions.length], ["records", "Records", recs.length], ["exercises", "Exercises", S.exercises.length]], "trainTab");

    if (trainTab === "workouts") {
      const lastDone = (id) => S.sessions.filter((s) => s.templateId === id).map((s) => s.date).sort().at(-1);
      h += S.templates
        .map((t) => {
          const ld = lastDone(t.id);
          return `<div class="wcard"><div class="row"><span class="t grow">${esc(t.name)}</span><span class="tiny muted">${ld ? "last " + ago(ld) : "not done yet"}</span></div>
          <div class="exs">${t.items.map((i) => ex[i.exId]).filter(Boolean).map((e) => `<span style="border-color:var(--${KIND_COLOR[e.kind]})">${esc(e.name)}</span>`).join("") || "<span>no exercises</span>"}</div>
          <div class="btns"><button class="btn primary" data-a="startTemplate" data-id="${t.id}">Start</button><button class="btn" data-a="editTemplate" data-id="${t.id}">Edit</button></div></div>`;
        })
        .join("");
      h += `<button class="btn add" data-a="newTemplate">+ New workout</button>`;
      if (!S.templates.length) h += `<div class="tiny muted" style="margin-top:8px">Make a workout once (e.g. Push day with its exercises), then start it with one tap. Sets are pre-filled with last time's numbers.</div>`;
    } else if (trainTab === "history") {
      const list = [...S.sessions].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 80);
      if (!list.length) h += `<div class="empty">Finished workouts show up here.</div>`;
      const thisWeek = weekStart(C.localISO());
      const weeks = [];
      for (const s of list) {
        const ws = weekStart(s.date);
        if (weeks.at(-1)?.ws !== ws) weeks.push({ ws, items: [] });
        weeks.at(-1).items.push(s);
      }
      for (const w of weeks) {
        const label = w.ws === thisWeek ? "This week" : w.ws === C.addDays(thisWeek, -7) ? "Last week" : `Week of ${dateLabel(w.ws)}`;
        h += `<div class="week"><span>${label}</span><span>${plural(w.items.length, "workout")} · ${f0(w.items.reduce((a, s) => a + sessionKcal(s), 0))} kcal</span></div>`;
        h += w.items.map((s) => `<button class="item" data-a="openSession" data-id="${s.id}">${dateBlock(s.date)}<div class="grow"><div class="t">${esc(s.name)}</div><div class="s">${sessionSummary(s)}</div></div><div class="k">${f0(sessionKcal(s))} <span class="tiny muted">kcal</span></div></button>`).join("");
      }
    } else if (trainTab === "records") {
      h += recs.length
        ? `<div class="tiles">${recs.map(({ e, r }) => `<button class="tile" style="--kc:var(--${KIND_COLOR[e.kind]})" data-a="showStrength" data-id="${e.id}"><div class="n ellipsis">${esc(e.name)}</div><b>${C.describeSet(e.kind, r.best.set)}</b><small>${e.kind === "weights" ? `1RM ≈ ${f0(r.best.value)} kg · ` : ""}${dateLabel(r.best.date)}</small></button>`).join("")}</div>
          <div class="tiny muted" style="margin-top:8px">Your best set for each exercise. Tap one to see its progress.</div>`
        : `<div class="empty">Your best sets show up here after your first workout.</div>`;
    } else {
      for (const kind of Object.keys(C.KINDS)) {
        const list = S.exercises.filter((e) => e.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
        h += sec(KIND_COLOR[kind], C.KINDS[kind].label, `<span class="tiny muted">${C.KINDS[kind].hint}</span>`,
          list.map((e) => `<button class="item" data-a="editExercise" data-id="${e.id}"><div class="grow t">${esc(e.name)}</div><div class="s">MET ${f1(e.met || C.DEFAULT_MET[e.kind])}</div></button>`).join("") || `<div class="empty">None yet.</div>`,
          act("newExercise", "+ New", `data-k="${kind}"`));
      }
    }
    return h;
  },

  body() {
    const w = S.weights.find((x) => x.date === date);
    const tr = trendAsc();
    const t = tr.at(-1);
    const weekAgo = trendAt(C.addDays(C.localISO(), -7));
    const labels = C.daysBack(C.localISO(), 60);
    const byDate = Object.fromEntries(S.weights.map((x) => [x.date, x.kg]));
    const recent = [...S.weights].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 6);
    let h = targetCard();
    h += sec("accent", `Weight · ${dateLabel(date)}`, t ? `${f1(t.trend)} kg` : "",
      `<div class="sec-b"><div class="inline"><input id="bw" inputmode="decimal" placeholder="${t ? f1(t.kg) : "kg"}" value="${w ? f1(w.kg) : ""}"><button class="btn primary" data-a="saveWeight">Save</button></div>
      ${t ? `<div class="small muted" style="margin-top:8px">Trend ${f1(t.trend)} kg${weekAgo != null && tr.length > 2 ? ` · ${sgn(t.trend - weekAgo, f2(Math.abs(t.trend - weekAgo)))} kg in 7 days` : ""}</div>` : ""}</div>
      ${weightChart(labels, "Last 60 days", "")}
      ${recent.map((x) => `<button class="item" data-a="deleteWeight" data-id="${x.id}"><div class="grow">${dateLabel(x.date)}</div><div class="k">${f1(x.kg)} kg</div><span class="muted">✕</span></button>`).join("")}`);

    const sl = C.daysBack(C.localISO(), 14);
    const sv = sl.map((d) => S.steps[d] || null);
    const avg = C.mean(sv.filter(Boolean));
    h += sec("good", `Steps · ${dateLabel(date)}`, avg ? `avg ${f0(avg)}` : "",
      `<div class="sec-b"><div class="inline"><input id="st" inputmode="numeric" placeholder="steps" value="${S.steps[date] || ""}"><button class="btn primary" data-a="saveSteps">Save</button></div>
      <button class="btn" data-a="pasteSteps">Paste steps from Health</button></div>
      ${chartBox("Last 14 days", "", chart({ labels: sl, series: [{ type: "bar", name: "steps", values: sv, color: col("good"), tip: (v) => f0(v) }], refs: avg ? [{ value: avg, color: col("muted"), name: "average" }] : [], fmt: (v) => (v >= 1000 ? f1(v / 1000) + "k" : f0(v)) }), null, "steps")}`);
    const hasSteps = Object.keys(S.steps).length > 0;
    h += `<details class="box" ${hasSteps ? "" : "open"}><summary>Get steps from Apple Health</summary><ol>
      <li>Tap <b>Install steps shortcut</b> below, then <b>Add Shortcut</b>.</li>
      <li>Run <b>thor steps</b> from the Shortcuts app or your home screen. The first time, allow access to Steps in Health.</li>
      <li>Come back to thor and tap <b>Paste steps from Health</b>. The last 7 days are filled in.</li></ol>
      <a class="btn primary" href="${STEPS_SHORTCUT}" target="_blank" rel="noopener">Install steps shortcut</a>
      <details class="box" style="margin-top:12px"><summary>Or build it by hand</summary><ol>
      <li>Open <b>Shortcuts</b> → <b>+</b> → name it <b>thor steps</b>.</li>
      <li>Add <b>Find Health Samples</b>: Type is <b>Steps</b>, Start Date is <b>in the last 7 days</b>, Group By <b>Day</b>.</li>
      <li>Add <b>Repeat with Each</b> (Health Samples). Inside it add <b>Format Date</b> (Repeat Item → Start Date, Custom <code>yyyy-MM-dd</code>) and <b>Text</b>: Formatted Date, a space, Repeat Item → Value.</li>
      <li>After End Repeat add <b>Combine Text</b> (Repeat Results, New Lines) and <b>Copy to Clipboard</b>.</li>
      <li>Run it, open thor and tap <b>Paste steps from Health</b>. The last 7 days are filled in.</li></ol></details></details>`;
    return h;
  },

  stats() {
    const first = weightsAsc()[0]?.date ?? "9";
    const labels = C.daysBack(C.localISO(), range);
    const days = labels.map(day);
    const c = coach();
    let h = `<div class="chips" style="margin-top:0">${[7, 30, 90, 365].map((n) => `<button class="chip ${range === n ? "on" : ""}" data-a="range" data-n="${n}">${n === 365 ? "1 year" : n + " days"}</button>`).join("")}</div>
      <button class="btn add" data-a="copyAI" style="margin:0 0 12px">Copy ${range === 365 ? "1 year" : range + " days"} for AI advice</button>`;
    const bs = burnStatus(c);
    h += `<div class="card"><div class="kv"><span>Resting burn</span><span>${f0(c.rest)} kcal <span class="muted">${bs.word}</span></span></div>
      <div class="tiny muted">${bs.note}</div>
      <div class="kv total"><span>Daily goal</span><span>${f0(c.target)} kcal + steps and workouts · ${f0(c.protein)} g protein</span></div>
      <button class="link" data-a="nav" data-v="settings" style="margin-top:6px">Change goal ›</button></div>`;
    h += targetCard();

    h += `<div class="tiny muted" style="margin:-2px 0 8px">Tap or drag sideways on a chart to see the exact values of a day.</div><div class="charts">`;
    const wBy = Object.fromEntries(S.weights.map((x) => [x.date, x.kg]));
    const lastW = weightsAsc().at(-1)?.date ?? "";
    const trendVals = labels.map((d) => (d >= first && d <= lastW ? trendAt(d) : null));
    const tv = trendVals.filter((v) => v != null);
    h += weightChart(labels, "Weight", tv.length ? `${f1(tv.at(-1))} kg` : "");

    const eaten = days.map((x) => (x.logged ? x.eat.kcal : null));
    h += chartBox("Eaten vs burned", "", chart({ labels, series: [{ type: "bar", name: "eaten", values: eaten, color: col("c"), tip: (v) => f0(v) + " kcal" }, { type: "line", name: "burned", values: days.map((x) => x.burn), color: col("good"), tip: (v) => f0(v) + " kcal" }, { type: "line", name: "balance", values: days.map((x) => (x.logged ? x.balance : null)), color: "transparent", tip: (v) => `<span class="${v <= 0 ? "good" : "bad"}">${sgn(v, f0(Math.abs(v)))}</span>`, hidden: true }] }), [[col("c"), "eaten"], [col("good"), "burned"]], "inout");

    const bal = days.map((x) => (x.logged ? x.balance : null));
    const balSum = bal.reduce((s, v) => s + (v || 0), 0);
    h += chartBox("Daily balance", `${sgn(balSum, f0(Math.abs(balSum)))} kcal`, chart({ labels, series: [{ type: "bar", name: "balance", values: bal, colorFn: (v) => (v <= 0 ? col("good") : col("bad")), tip: (v) => `${sgn(v, f0(Math.abs(v)))} kcal · ${sgn(v, f2(Math.abs(v / C.KCAL_PER_KG)))} kg` }] }), null, "balance");

    let cum = 0;
    const estLine = days.map((x) => (cum += x.logged ? x.balance / C.KCAL_PER_KG : 0));
    const t0 = tv[0];
    const real = trendVals.map((v) => (v != null && t0 != null ? v - t0 : null));
    h += chartBox("Expected vs real change", `${sgn(cum, f2(Math.abs(cum)))} kg`, chart({ labels, series: [{ type: "line", name: "predicted from calories", values: estLine, color: col("warn"), dash: true, tip: (v) => sgn(v, f2(Math.abs(v))) + " kg" }, { type: "line", name: "smoothed weight", values: real, color: col("accent"), tip: (v) => sgn(v, f2(Math.abs(v))) + " kg" }], fmt: f2 }), [[col("warn"), "predicted from calories"], [col("accent"), "smoothed weight"]], "change");

    // targets: one straight line each, from the average daily goal of the days you logged (steps and workouts included)
    const goalDays = days.filter((x) => x.logged);
    const avgGoal = C.mean((goalDays.length ? goalDays : [day(C.localISO())]).map((x) => dayGoal(x.d).goal));
    const mt = macroGoal(avgGoal);
    const macroLine = (name, key, color) => {
      const vals = days.map((x) => (x.logged ? x.eat[key] : null));
      return { type: "line", name, values: vals, color: col(color), width: 2.2, tip: (v) => `${f0(v)} g <span class="muted">/ ${f0(mt[key])}</span>` };
    };
    const avgOf = (key) => f0(C.mean(goalDays.map((x) => x.eat[key])));
    h += chartBox("Protein, carbs and fat", goalDays.length ? `P ${avgOf("protein")} · C ${avgOf("carbs")} · F ${avgOf("fat")} g` : "",
      chart({ labels, series: [macroLine("protein", "protein", "mp"), macroLine("carbs", "carbs", "mc"), macroLine("fat", "fat", "mf")],
        refs: [{ value: mt.protein, color: col("mp") }, { value: mt.carbs, color: col("mc") }, { value: mt.fat, color: col("mf") }] }),
      [[col("mp"), `protein · ${f0(mt.protein)} g`], [col("mc"), `carbs · ${f0(mt.carbs)} g`], [col("mf"), `fat · ${f0(mt.fat)} g`]], "macros");

    const alc = days.map((x) => x.eat.alcohol || null);
    const alcSum = alc.reduce((s, v) => s + (v || 0), 0);
    h += chartBox("Alcohol", `${f1(alcSum / C.STD_DRINK_G)} drinks`, chart({ labels, series: [{ type: "bar", name: "alcohol", values: alc, colorFn: (v) => (v >= C.HEAVY_DAY_G ? col("bad") : col("warn")), tip: (v) => `${f0(v)} g · ${f1(v / C.STD_DRINK_G)} drinks` }], refs: [{ value: C.HEAVY_DAY_G, color: col("bad") }] }), null, "alcohol");

    const st = days.map((x) => x.steps || null);
    const sAvg = C.mean(st.filter(Boolean));
    h += chartBox("Steps", sAvg ? `avg ${f0(sAvg)}` : "", chart({ labels, series: [{ type: "bar", name: "steps", values: st, color: col("accent"), tip: (v) => f0(v) }], refs: sAvg ? [{ value: sAvg, color: col("muted"), name: "average" }] : [], fmt: (v) => (v >= 1000 ? f1(v / 1000) + "k" : f0(v)) }), null, "steps");

    const tr = days.map((x) => x.train || null);
    h += chartBox("Training", `${f0(tr.reduce((s, v) => s + (v || 0), 0))} kcal`, chart({ labels, series: [{ type: "bar", name: "training", values: tr, color: col("good"), tip: (v) => f0(v) + " kcal" }] }), null, "training");
    h += `</div>`;

    const recs = allRecords();
    if (recs.length) {
      const sel = recs.find((x) => x.e.id === strengthEx) || recs[0];
      const hist = sel.r.history.filter((x) => x.date >= labels[0]);
      const unit = sel.e.kind === "weights" ? " kg" : sel.e.kind === "time" ? " min" : " reps";
      h += `<h2>Strength</h2><div class="chips">${recs.map(({ e }) => `<button class="chip ${e.id === sel.e.id ? "on" : ""}" data-a="showStrength" data-id="${e.id}">${esc(e.name)}</button>`).join("")}</div>`;
      const vals = hist.map((x) => (sel.e.kind === "bodyweight" ? +x.set.reps || 0 : x.value));
      h += chartBox(sel.e.name, `best ${C.describeSet(sel.e.kind, sel.r.best.set)}`, hist.length ? chart({ labels: hist.map((x) => x.date), series: [{ type: "line", name: "best set", values: vals, color: col("p"), tip: (v, i) => C.describeSet(sel.e.kind, hist[i].set) + (sel.e.kind === "weights" ? ` · 1RM ≈ ${f0(v)} kg` : "") }, { type: "dots", values: vals, color: col("p"), r: 2.5, noTip: true }], fmt: (v) => f0(v) }) : `<div class="nodata">No sets in this period</div>`, null, "strength");
    }
    return h;
  },

  settings() {
    const p = S.profile, g = S.goal, c = coach();
    const ph = C.PHASES[g.phase];
    let h = `<h2>You</h2>
      <div class="seg">${[["m", "Male"], ["f", "Female"]].map(([k, l]) => `<button class="${p.sex === k ? "on" : ""}" data-a="setSex" data-v="${k}">${l}</button>`).join("")}</div>
      <div class="grid2"><label class="f"><span>Age</span><input inputmode="numeric" value="${p.age || ""}" data-ch="profile" data-k="age"></label>
      <label class="f"><span>Height (cm)</span><input inputmode="numeric" value="${p.height || ""}" data-ch="profile" data-k="height"></label></div>
      <label class="f"><span>Daily life (without training and steps)</span><select data-ch="profile" data-k="activity">${[[1.2, "Desk job / mostly sitting"], [1.3, "On your feet some of the day"], [1.45, "On your feet most of the day"], [1.6, "Physical job"]].map(([v, l]) => `<option value="${v}" ${+p.activity === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <div class="tiny muted" style="margin-top:6px">Resting burn ${f0(C.bmr(p, c.kg))} kcal (Mifflin–St Jeor at ${f1(c.kg)} kg). Steps and workouts are added on top.</div>`;

    h += `<h2>Goal</h2><div class="seg">${Object.entries(C.PHASES).map(([k, v]) => `<button class="${g.phase === k ? "on" : ""}" data-a="setPhase" data-v="${k}">${v.label}</button>`).join("")}</div>
      <div class="grid2">${g.phase !== "maintain" ? `<label class="f"><span>% body weight / week</span><input inputmode="decimal" value="${g.rate}" data-ch="goal" data-k="rate"></label>` : ""}
      <label class="f"><span>Protein g per kg</span><input inputmode="decimal" value="${g.protein}" data-ch="goal" data-k="protein"></label>
      <label class="f"><span>Fat % of calories</span><input inputmode="decimal" value="${g.fatPct ?? 25}" data-ch="goal" data-k="fatPct"></label></div>
      <div class="tiny muted" style="margin-top:6px">Carbs fill the rest of your calorie goal. Today: protein ${f0(macroGoal(c.target).protein)} g · fat ${f0(macroGoal(c.target).fat)} g · carbs ${f0(macroGoal(c.target).carbs)} g, plus more carbs and fat when steps and workouts raise the goal.</div>
      ${g.phase !== "maintain" ? `<div class="tiny muted" style="margin-top:6px">${f2(((Math.min(g.rate, ph.max) / 100) * c.kg))} kg/week ≈ ${f0(((Math.min(g.rate, ph.max) / 100) * c.kg * C.KCAL_PER_KG) / 7)} kcal/day. Max ${ph.max}%: faster ${g.phase === "cut" ? "loss costs muscle" : "gain is mostly fat"}.</div>` : ""}
      ${g.phase !== "maintain" ? `<div class="grid2"><label class="f"><span>Target weight (kg)</span><input inputmode="decimal" placeholder="none" value="${g.targets?.[g.phase]?.kg || ""}" data-ch="target" data-k="kg"></label>
      <label class="f"><span>Start weight (kg)</span><input inputmode="decimal" placeholder="${f1(c.kg)}" value="${g.targets?.[g.phase]?.start || ""}" data-ch="target" data-k="start"></label></div>
      <div class="tiny muted" style="margin-top:6px">Progress is counted from the start weight. It's set to your smoothed weight when you enter a target; change it to count from earlier.</div>` : ""}
      <div class="card" style="margin-top:12px"><div class="kv"><span>Resting burn</span><span>${f0(c.rest)} kcal · ${burnStatus(c).word}</span></div>
      <div class="kv total"><span>Daily goal</span><span>${f0(c.target)} kcal + that day's steps and workouts</span></div>
      <div class="tiny muted" style="margin-top:6px">Each day: what you burned that day − your deficit. In the morning you see the resting goal; your steps and workouts add to it as you log them.</div></div>`;

    h += `<h2>Style</h2><div class="styles">${Object.entries(STYLES).map(([k, st]) => { const t = THEMES[st.theme]; return `<button class="stylep st-${k} ${S.style === k ? "on" : ""}" data-a="setStyle" data-v="${k}" style="background:${t.bg};color:${t.text};border-color:${t.line}"><b style="color:${t.accent}">811</b><span>${st.name}</span><small style="color:${t.muted}">${st.hint}</small></button>`; }).join("")}</div>`;
    h += `<h2>Colors</h2><div class="themes">${Object.entries(THEMES).map(([k, t]) => `<button class="theme ${S.theme === k ? "on" : ""}" data-a="setTheme" data-v="${k}" style="background:${t.bg};color:${t.text};border-color:${t.line}"><div class="sw">${(S.style === "classic" ? ["accent", "good", "warn", "bad", "p"] : ["surf", "line", "text", "accent", "bad"]).map((x) => `<i style="background:${t[x]}"></i>`).join("")}</div><span>${t.name}</span></button>`).join("")}</div>`;

    h += `<h2>Backup</h2><div class="card small"><div>Your data is stored only on this phone. Save a backup file now and then (to Files, iCloud Drive or AirDrop to your Mac). Deleting the app from the home screen deletes the data.</div>
      <div class="muted" style="margin-top:6px">Last backup: ${S.lastBackup ? dateLabel(S.lastBackup) : "never"}</div></div>
      <div class="btns"><button class="btn primary" data-a="backup">Save backup</button><button class="btn" data-a="restorePick">Restore</button></div>
      <input type="file" id="restore-file" accept="application/json,.json" style="display:none" data-ch="restore">`;
    h += `<h2>Danger</h2><button class="btn danger" data-a="wipe">Delete all data</button>
      <div class="tiny muted" style="margin:14px 0">thor · ${plural(S.foods.length, "food")} · ${(S.log.length === 1 ? "1 log entry" : `${S.log.length} log entries`)} · ${plural(S.sessions.length, "workout")} · ${plural(S.weights.length, "weigh-in")}</div>`;
    return h;
  },
};

const UNIT_BADGE = { g: ["100 g", "c"], ml: ["100 ml", "f"], pc: ["1 pc", "p"] };
const matches = (name, q) => !q || q.split(/\s+/).every((w) => name.toLowerCase().includes(w));
function foodSub(f) {
  return f.abv > 0 ? `${f1(f.abv)}% alcohol · ${f1(f.carbs)} g carbs` : `P ${f1(f.protein)} · C ${f1(f.carbs)} · F ${f1(f.fat)}`;
}
function foodRow(f, action) {
  const [u, c] = f.abv > 0 ? ["drink", "warn"] : UNIT_BADGE[f.unit];
  return `<button class="item" data-a="${action}" data-id="${f.id}"><div class="grow"><div class="t ellipsis">${esc(f.name)}</div><div class="s ellipsis">${foodSub(f)}</div></div><div class="k">${f0(f.kcal)}<div class="unit" style="color:var(--${c})">kcal / ${f.abv > 0 ? "100 ml" : u}</div></div></button>`;
}
const foodRows = (foods, action) => foods.slice(0, 300).map((f) => foodRow(f, action)).join("");
/** Food tab list: search + category, alphabetical. Searching looks in every category. */
function libraryRows() {
  const q = foodQuery.trim().toLowerCase();
  const inCat = (f) => q || foodCat === "all" || (foodCat === "mine" ? !f.cat : f.cat === foodCat);
  const list = S.foods.filter((f) => inCat(f) && matches(f.name, q)).sort((a, b) => a.name.localeCompare(b.name));
  return list.length ? list.map((f) => foodRow(f, "editFood")).join("") : emptyNew();
}
const emptyNew = () => `<button class="empty" data-a="newFood" data-log="1">No match. Tap to create it.</button>`;

// ------------------------------------------------------------------ meals (recipes)

function mealTotals(m) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, alcohol: 0, missing: 0 };
  for (const it of m.items) {
    const f = foodById()[it.foodId];
    if (!f) { t.missing++; continue; }
    const p = C.portion(f, num(it.amount));
    for (const k of ["kcal", "protein", "carbs", "fat", "alcohol"]) t[k] += p[k];
  }
  return t;
}
/** A meal as something you can log: per portion, or per 100 g of the cooked food. */
function mealAsFood(m, mode) {
  const t = mealTotals(m);
  const div = mode === "g" ? num(m.cookedG) / 100 : num(m.portions) || 1;
  const k = div > 0 ? 1 / div : 0;
  return { id: m.id, name: m.name, unit: mode === "g" ? "g" : "pc", kcal: t.kcal * k, protein: t.protein * k, carbs: t.carbs * k, fat: t.fat * k, alc: t.alcohol * k, abv: 0, isMeal: true };
}
function mealRow(m, action) {
  const t = mealTotals(m), n = num(m.portions) || 1;
  return `<button class="item" data-a="${action}" data-id="${m.id}"><div class="grow"><div class="t ellipsis">${esc(m.name)}<span class="badge" style="color:var(--p)">meal</span></div><div class="s ellipsis">${plural(m.items.length, "ingredient")} · ${f0(t.kcal)} kcal total${n !== 1 ? ` · ${f1(n)} portions` : ""}</div></div><div class="k">${f0(t.kcal / n)}<div class="unit" style="color:var(--p)">kcal / portion</div></div></button>`;
}

function allRecords() {
  return once("records", () => {
    const used = new Set(S.sessions.flatMap((s) => s.items.map((i) => i.exId)));
    return S.exercises
      .filter((e) => used.has(e.id))
      .map((e) => ({ e, r: C.records(S.sessions, e.id, e.kind) }))
      .filter((x) => x.r.best)
      .sort((a, b) => (a.r.best.date < b.r.best.date ? 1 : -1));
  });
}

// ------------------------------------------------------------------ workout in progress

function setInputs(kind, s, i, j) {
  const inp = (k, ph, w) => `<input inputmode="decimal" style="width:${w}px" data-in="wSet" data-i="${i}" data-j="${j}" data-k="${k}" value="${esc(s[k] ?? "")}" placeholder="${ph}">`;
  if (kind === "weights") return `${inp("kg", "kg", 72)}<span class="u">kg ×</span>${inp("reps", "reps", 60)}<span class="u">reps</span>`;
  if (kind === "bodyweight") return `${inp("reps", "reps", 64)}<span class="u">reps</span>${inp("kg", "+kg", 60)}<span class="u">extra</span>`;
  return `${inp("min", "min", 72)}<span class="u">min</span>`;
}

function workoutView() {
  const a = S.active, ex = exById();
  let h = `<input id="w-name" value="${esc(a.name)}" placeholder="Workout name" data-in="wName" style="font-weight:600;font-size:18px">
    <div class="small muted" style="margin:8px 0 2px">${dateLabel(a.date)} · <span id="w-kcal">${f0(C.sessionKcal(a, ex, weightAt(a.date)))}</span> kcal · body weight ${f1(weightAt(a.date))} kg</div>`;
  a.items.forEach((it, i) => {
    const e = ex[it.exId];
    if (!e) return;
    const last = lastSets(e.id, a.id);
    h += `<div class="exhead" style="--kc:var(--${KIND_COLOR[e.kind]})"><span class="t">${esc(e.name)}</span><span class="tiny" style="color:var(--kc)">${C.KINDS[e.kind].hint}</span><button class="x muted" style="padding:4px 6px" data-a="wRemoveEx" data-i="${i}">✕</button></div>`;
    it.sets.forEach((s, j) => (h += `<div class="setrow"><span class="n">${j + 1}</span>${setInputs(e.kind, s, i, j)}<span class="grow"></span><button class="x" data-a="wRemoveSet" data-i="${i}" data-j="${j}">−</button></div>`));
    h += `<div class="row" style="padding:8px 0"><button class="link" data-a="wAddSet" data-i="${i}">+ Set</button><span class="grow"></span>${last ? `<span class="tiny muted ellipsis">last: ${last.map((s) => C.describeSet(e.kind, s)).join(", ")}</span>` : ""}</div>`;
  });
  h += `<button class="btn" data-a="wAddEx">+ Add exercise</button>
    <button class="btn primary" style="margin-top:16px" data-a="wFinish">${a.editing ? "Save" : "Finish workout"}</button>
    <div class="btns">${a.editing ? `<button class="btn" data-a="wCancel">Cancel</button><button class="btn danger" data-a="wDelete">Delete</button>` : `<button class="btn" data-a="wSaveTemplate">Save as my workout</button><button class="btn danger" data-a="wDiscard">Discard</button>`}</div>`;
  return h;
}

function blankSetFrom(prev) {
  return prev ? { reps: prev.reps || "", kg: prev.kg || "", min: prev.min || "" } : { reps: "", kg: "", min: "" };
}

// ------------------------------------------------------------------ sheets (a stack, so "back" works)

let stack = [];
function sheet(fn) {
  stack.push(fn);
  drawSheet();
}
function drawSheet(focus = true) {
  const top = stack.at(-1);
  document.body.classList.toggle("sheet", !!top);
  if (!top) {
    $("sheet").innerHTML = "";
    $("sheet").className = "";
    return;
  }
  $("sheet").className = top.tall ? "tall" : "";
  $("sheet").innerHTML = (stack.length > 1 ? `<button class="back" data-a="back">‹ Back</button>` : "") + top();
  if (focus) $("sheet").querySelector("[autofocus]")?.focus();
}
function back() {
  stack.pop();
  drawSheet();
}
function closeSheet() {
  stack = [];
  drawSheet();
}

// --- log food: pick → amount. The same picker adds ingredients to a meal (target "meal").
let pick = { q: "", filter: "all", target: "log" };
function pickSheet() {
  const meal = pick.target === "meal";
  return `<h3>${meal ? "Add ingredient" : "Add food"}</h3><div class="inline" style="margin-top:10px"><input id="pf-q" placeholder="Search your foods" value="${esc(pick.q)}" data-in="pickSearch" autocomplete="off"><button class="btn" data-a="newFood" data-log="1">+ New</button></div>
    ${meal ? `<div style="height:10px"></div>` : `<div class="chips">${[["all", "All"], ["meals", "Meals"], ["drinks", "Drinks"]].map(([k, l]) => `<button class="chip ${pick.filter === k ? "on" : ""}" data-a="pickFilter" data-v="${k}">${l}</button>`).join("")}</div>`}
    <div class="list fill" id="pf-list">${pickList()}</div>`;
}
pickSheet.tall = true;
function pickList() {
  const q = pick.q.trim().toLowerCase();
  const recent = once("recent", () => {
    const r = {};
    for (const e of S.log) {
      const k = e.foodId || e.mealId;
      if (k && (r[k] || "") < e.date + e.time) r[k] = e.date + e.time;
    }
    return r;
  });
  const order = (a, b) => (recent[b.id] || "").localeCompare(recent[a.id] || "") || a.name.localeCompare(b.name);
  const meals = pick.target === "log" && pick.filter !== "drinks" ? S.meals.filter((m) => matches(m.name, q)).sort(order) : [];
  const foods = pick.filter === "meals" && pick.target === "log" ? [] : S.foods.filter((f) => (pick.filter !== "drinks" || f.abv > 0) && matches(f.name, q)).sort(order);
  if (!meals.length && !foods.length)
    return pick.filter === "meals" && pick.target === "log" ? `<button class="empty" data-a="newMeal">No meals yet. Tap to make one from ingredients.</button>` : emptyNew();
  return meals.map((m) => mealRow(m, "pickMeal")).join("") + foodRows(foods, "pickFood");
}

let entry = null; // { id?, date, time, food, amount, meal?, mode?, mealId? }
const amountChips = (f) => (f.isMeal ? (f.unit === "pc" ? [0.5, 1, 1.5, 2] : [100, 200, 300, 400]) : f.unit === "pc" ? [1, 2, 3, 4] : f.unit === "g" ? [50, 100, 150, 200, 300] : f.abv > 20 ? [40, 80, 120, 200] : f.abv >= 8 ? [150, 250, 375, 750] : f.abv > 0 ? [330, 500, 1000] : [100, 200, 250, 500]);
const defaultAmount = (f) => (f.unit === "pc" ? 1 : f.unit === "g" ? 100 : f.abv > 20 ? 40 : f.abv >= 8 ? 150 : f.abv > 0 ? 500 : 250);
const unitWord = (f, n) => (f.unit === "pc" ? (f.isMeal ? (n === 1 ? "portion" : "portions") : n === 1 ? "pc" : "pcs") : C.UNITS[f.unit].short);

function amountSheet() {
  const f = entry.food;
  const m = entry.meal;
  const per = f.isMeal ? (f.unit === "pc" ? "portion" : "100 g cooked") : C.UNITS[f.unit].label;
  return `<h3>${esc(f.name)}${f.isMeal ? `<span class="badge" style="color:var(--p)">meal</span>` : ""}</h3><div class="small muted">${f0(f.kcal)} kcal per ${per}${f.abv > 0 ? ` · ${f1(f.abv)}% alcohol` : ""}</div>
    ${m && num(m.cookedG) > 0 ? `<div class="seg" style="margin-top:12px">${[["pc", "Portions"], ["g", "Grams"]].map(([k, l]) => `<button class="${entry.mode === k ? "on" : ""}" data-a="mealMode" data-v="${k}">${l}</button>`).join("")}</div>` : ""}
    <label class="f"><span>Amount (${f.unit === "pc" ? (f.isMeal ? "portions" : "pieces") : C.UNITS[f.unit].short})</span><input id="en-amt" inputmode="decimal" value="${entry.amount}" data-in="amountCalc" autofocus></label>
    <div class="chips">${amountChips(f).map((n) => `<button class="chip" data-a="setAmount" data-n="${n}">${n} ${unitWord(f, n)}</button>`).join("")}</div>
    <div id="en-calc">${amountCalc()}</div>
    <label class="f"><span>Time</span><input id="en-time" type="time" value="${entry.time}"></label>
    <button class="btn primary" data-a="saveEntry">${entry.id ? "Save" : "Add"}</button>
    ${entry.id ? `<button class="btn danger" data-a="deleteEntry">Delete</button>` : ""}`;
}
function amountCalc() {
  const p = C.portion(entry.food, num($("en-amt")?.value ?? entry.amount));
  return `<div class="kv total"><span><b style="font-size:22px;color:var(--text)">${f0(p.kcal)}</b> kcal</span><span class="small muted">${p.alcohol > 0 ? `${f0(p.alcohol)} g alcohol · ${f1(p.alcohol / C.STD_DRINK_G)} drinks` : `P ${f1(p.protein)} · C ${f1(p.carbs)} · F ${f1(p.fat)}`}</span></div>`;
}
function openMealEntry(m) {
  entry = { date, time: hm(), meal: m, mode: "pc", food: mealAsFood(m, "pc"), amount: 1 };
  sheet(amountSheet);
}

// --- meal editor
let md = null; // meal draft
function mealSheet() {
  const foods = foodById();
  let h = `<h3>${md.id ? "Edit meal" : "New meal"}</h3>
    <label class="f"><span>Name</span><input id="md-name" value="${esc(md.name)}" data-in="mdName" placeholder="e.g. Chicken curry" ${md.id ? "" : "autofocus"}></label>
    <div class="lbl" style="margin-top:16px">Ingredients · what went into the pot</div><div class="mlist">`;
  md.items.forEach((it, i) => {
    const f = foods[it.foodId];
    h += f
      ? `<div class="mrow"><span class="nm ellipsis">${esc(f.name)}</span><input inputmode="decimal" value="${esc(it.amount)}" data-in="mdAmt" data-i="${i}"><span class="u">${C.UNITS[f.unit].short}</span><span class="kc" id="md-k${i}">${f0(C.portion(f, num(it.amount)).kcal)}</span><button class="muted rm" data-a="mdRemove" data-i="${i}">✕</button></div>`
      : `<div class="mrow"><span class="nm muted">Deleted food</span><button class="muted rm" data-a="mdRemove" data-i="${i}">✕</button></div>`;
  });
  if (!md.items.length) h += `<div class="empty">Add each ingredient with the amount you used.</div>`;
  h += `</div><button class="btn add" data-a="mdAdd">+ Add ingredient</button>
    <div class="grid2"><label class="f"><span>Portions it makes</span><input inputmode="decimal" value="${esc(md.portions)}" data-in="mdField" data-k="portions" placeholder="1"></label>
    <label class="f"><span>Cooked weight g</span><input inputmode="decimal" value="${esc(md.cookedG || "")}" data-in="mdField" data-k="cookedG" placeholder="optional"></label></div>
    <div class="tiny muted" style="margin-top:6px">Weigh the finished food (without the pot) if you want to log it by grams.</div>
    <div id="md-total">${mealTotalHtml()}</div>
    <button class="btn primary" data-a="saveMeal">Save meal</button>
    ${md.id ? `<div class="btns"><button class="btn" data-a="logMeal">Log it</button><button class="btn danger" data-a="deleteMeal">Delete</button></div>` : ""}`;
  return h;
}
function mealTotalHtml() {
  const t = mealTotals(md), n = num(md.portions) || 1, g = num(md.cookedG);
  return `<div class="card" style="margin-top:12px;border-top:2px solid var(--p)"><div class="kv"><span>Total</span><span><b style="font-size:22px">${f0(t.kcal)}</b> kcal</span></div>
    <div class="kv"><span>Protein · carbs · fat</span><span>${f0(t.protein)} · ${f0(t.carbs)} · ${f0(t.fat)} g</span></div>
    <div class="kv total"><span>1 portion${n !== 1 ? ` (of ${f1(n)})` : ""}</span><span>${f0(t.kcal / n)} kcal · ${f0(t.protein / n)} g protein</span></div>
    ${g ? `<div class="kv"><span>100 g cooked</span><span>${f0((t.kcal / g) * 100)} kcal</span></div>` : ""}</div>`;
}

// --- food in the library
let ff = null; // food draft
function foodFormSheet() {
  const kcalAuto = 4 * num(ff.protein) + 4 * num(ff.carbs) + 9 * num(ff.fat) + (ff.unit === "ml" ? num(ff.abv) * C.ETHANOL_G_PER_ML * 7 : 0);
  const field = (k, l) => `<label class="f"><span>${l}</span><input id="ff-${k}" inputmode="decimal" value="${esc(ff[k] ?? "")}" ${k === "kcal" ? `placeholder="${kcalAuto ? f0(kcalAuto) : ""}"` : ""}></label>`;
  return `<h3>${ff.id ? "Edit food" : "New food"}</h3>
    <label class="f"><span>Name</span><input id="ff-name" value="${esc(ff.name)}" ${ff.id ? "" : "autofocus"} placeholder="e.g. Egg"></label>
    <div class="lbl" style="margin-top:12px">Values per</div>
    <div class="seg">${Object.entries(C.UNITS).map(([k, u]) => `<button class="${ff.unit === k ? "on" : ""}" data-a="ffUnit" data-u="${k}">${u.label}</button>`).join("")}</div>
    <div class="grid2">${field("kcal", "kcal")}${field("protein", "Protein g")}${field("carbs", "Carbs g")}${field("fat", "Fat g")}</div>
    ${ff.unit === "ml" ? `<label class="f"><span>Alcohol % (drinks only)</span><input id="ff-abv" inputmode="decimal" value="${esc(ff.abv || "")}" placeholder="e.g. 5 for beer"></label>` : ""}
    <div class="tiny muted" style="margin-top:6px">Leave kcal empty to compute it from the macros${ff.unit === "ml" ? " and alcohol" : ""}.</div>
    <button class="btn primary" style="margin-top:14px" data-a="saveFood">${ff.thenLog ? "Save and log it" : "Save"}</button>
    ${ff.id ? `<div class="btns"><button class="btn" data-a="logFood" data-id="${ff.id}">Log it</button><button class="btn danger" data-a="deleteFood">Delete</button></div>` : ""}`;
}
function readFF() {
  for (const k of ["name", "kcal", "protein", "carbs", "fat", "abv"]) if ($("ff-" + k)) ff[k] = $("ff-" + k).value;
}

// --- exercises
let xf = null; // exercise draft
let exPick = { q: "", target: "workout" };
function exPickSheet() {
  return `<h3>Add exercise</h3><div class="inline" style="margin-top:10px"><input id="xp-q" placeholder="Search exercises" value="${esc(exPick.q)}" data-in="exSearch" autocomplete="off"><button class="btn" data-a="newExercise" data-pick="1">+ New</button></div>
    <div class="list fill" id="xp-list" style="margin-top:10px">${exPickList()}</div>`;
}
exPickSheet.tall = true;
function exPickList() {
  const q = exPick.q.trim().toLowerCase();
  const list = S.exercises.filter((e) => !q || q.split(/\s+/).every((w) => e.name.toLowerCase().includes(w))).sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) return `<button class="empty" style="width:100%" data-a="newExercise" data-pick="1">No match. Tap to create it.</button>`;
  return list.map((e) => `<button class="item" data-a="pickEx" data-id="${e.id}"><div class="grow"><div class="t">${esc(e.name)}</div><div class="s">${C.KINDS[e.kind].label} · ${C.KINDS[e.kind].hint}</div></div></button>`).join("");
}
function exFormSheet() {
  return `<h3>${xf.id ? "Edit exercise" : "New exercise"}</h3>
    <label class="f"><span>Name</span><input id="xf-name" value="${esc(xf.name)}" ${xf.id ? "" : "autofocus"} placeholder="e.g. Push-ups"></label>
    <div class="lbl" style="margin-top:12px">Type</div>
    <div class="seg">${Object.entries(C.KINDS).map(([k, v]) => `<button class="${xf.kind === k ? "on" : ""}" data-a="xfKind" data-v="${k}">${v.label}</button>`).join("")}</div>
    <div class="tiny muted" style="margin-top:6px">${{ weights: "Log reps × kg. Each set counts about 2 minutes of work and rest.", bodyweight: "Log reps. Your body weight (plus any extra kg) is what you move, so heavier = more kcal.", time: "Log minutes." }[xf.kind]}</div>
    <label class="f"><span>Effort (MET)</span><input id="xf-met" inputmode="decimal" value="${esc(xf.met ?? "")}" placeholder="${C.DEFAULT_MET[xf.kind]}"></label>
    <div class="tiny muted" style="margin-top:6px">How hard it is. 3.5 easy · 5 lifting · 8 push-ups, pull-ups · 10 running · 11 jump rope.</div>
    <button class="btn primary" style="margin-top:14px" data-a="saveExercise">Save</button>
    ${xf.id ? `<button class="btn danger" data-a="deleteExercise">Delete</button>` : ""}`;
}

// --- my workouts (templates)
let tpl = null;
function templateSheet() {
  const ex = exById();
  let h = `<h3>${tpl.id ? "Edit workout" : "New workout"}</h3>
    <label class="f"><span>Name</span><input id="tp-name" value="${esc(tpl.name)}" data-in="tplName" placeholder="e.g. Push day" ${tpl.id ? "" : "autofocus"}></label>
    <div class="lbl" style="margin-top:14px">Exercises</div><div class="list">`;
  tpl.items.forEach((it, i) => {
    const e = ex[it.exId];
    if (!e) return;
    const inp = (k, ph) => `<input inputmode="decimal" style="width:58px" data-in="tplField" data-i="${i}" data-k="${k}" value="${esc(it[k] ?? "")}" placeholder="${ph}">`;
    h += `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row"><span class="grow t">${esc(e.name)}</span><button class="muted" data-a="tplRemove" data-i="${i}">✕</button></div>
      <div class="setrow" style="border:0">${inp("sets", "3")}<span class="u">sets ×</span>${e.kind === "time" ? `${inp("min", "min")}<span class="u">min</span>` : `${inp("reps", "reps")}<span class="u">reps</span>`}${e.kind === "weights" ? `${inp("kg", "kg")}<span class="u">kg</span>` : ""}</div></div>`;
  });
  h += `</div><button class="btn" data-a="tplAddEx">+ Add exercise</button>
    <button class="btn primary" style="margin-top:14px" data-a="saveTemplate">Save</button>
    ${tpl.id ? `<div class="btns"><button class="btn" data-a="startTemplate" data-id="${tpl.id}">Start it</button><button class="btn danger" data-a="deleteTemplate">Delete</button></div>` : ""}`;
  return h;
}

// --- small sheets
function stepsSheet() {
  return `<h3>Steps · ${dateLabel(date)}</h3><label class="f"><span>Steps</span><input id="sh-steps" inputmode="numeric" value="${S.steps[date] || ""}" autofocus></label>
    <button class="btn primary" data-a="saveStepsSheet">Save</button><button class="btn" data-a="pasteSteps">Paste steps from Health</button>`;
}
function weightSheet() {
  const w = S.weights.find((x) => x.date === date);
  return `<h3>Weight · ${dateLabel(date)}</h3><label class="f"><span>kg</span><input id="sh-kg" inputmode="decimal" value="${w ? f1(w.kg) : ""}" placeholder="${f1(weightAt(date))}" autofocus></label>
    <div class="tiny muted" style="margin-top:6px">Best: mornings, after the toilet, before eating.</div>
    <button class="btn primary" data-a="saveWeightSheet">Save</button>`;
}

// ------------------------------------------------------------------ export for an AI

/** Everything from the selected range as a prompt you can paste into an AI chat. */
function aiPrompt(n) {
  const end = C.localISO();
  const labels = C.daysBack(end, n);
  const c = coach();
  const p = S.profile, g = S.goal;
  const ex = exById();
  const days = labels.map(day);
  const full = days.filter((d) => d.logged);
  const avg = (fn) => C.mean(full.map(fn));
  const long = (iso) => new Date(iso + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const tv = labels.map(trendAt).filter((v) => v != null);
  const out = [];
  out.push(`You are an experienced sports nutritionist. Analyze my food log below and give me practical nutrition advice.`, ``);
  out.push(`ABOUT ME`);
  out.push(`- ${p.sex === "f" ? "Female" : "Male"}, ${p.age} years, ${p.height} cm, daily life factor ${p.activity} (without training and steps)`);
  out.push(`- Weight: ${tv.length ? `${f1(tv.at(-1))} kg (trend)${tv.length > 1 ? `, ${sgn(tv.at(-1) - tv[0], f2(Math.abs(tv.at(-1) - tv[0])))} kg over the period` : ""}` : `${f1(c.kg)} kg`}`);
  out.push(`- Goal: ${C.PHASES[g.phase].label.toLowerCase()}${g.phase !== "maintain" ? ` ${g.rate}% of body weight per week` : ""} → ${f0(c.target)} kcal/day at rest plus whatever I burn with steps and workouts that day, protein target ${f0(c.protein)} g/day (${g.protein} g/kg)`);
  const tg = target();
  if (tg) out.push(`- Target weight: ${f1(tg.kg)} kg (started at ${f1(tg.start)} kg, now ${f1(tg.now)} kg smoothed, ${f0(tg.pct)}% done, ${f1(tg.left)} kg left${tg.weeksPlan ? `, ~${weeksText(tg.weeksPlan)} at my goal rate` : ""}${tg.weeksPace ? `, ~${weeksText(tg.weeksPace)} at my real pace of the last 4 weeks` : ""})`);
  out.push(`- Resting burn: ${f0(c.rest)} kcal/day without steps and training (${c.measured ? `formula corrected by ${Math.round(c.offset)} kcal from my intake and weight trend` : "estimated from formulas"})`, ``);
  out.push(`PERIOD: ${long(labels[0])} – ${long(end)} (${n} days, ${full.length} fully logged${days.some((d) => S.partial[d.d]) ? `, ${days.filter((d) => S.partial[d.d]).length} marked as partially logged` : ""})`);
  if (full.length) {
    out.push(`AVERAGE PER LOGGED DAY: ${f0(avg((d) => d.eat.kcal))} kcal · protein ${f0(avg((d) => d.eat.protein))} g · carbs ${f0(avg((d) => d.eat.carbs))} g · fat ${f0(avg((d) => d.eat.fat))} g · alcohol ${f0(avg((d) => d.eat.alcohol))} g · burned ${f0(avg((d) => d.burn))} kcal · balance ${sgn(avg((d) => d.balance), f0(Math.abs(avg((d) => d.balance))))} kcal`);
    const alcDays = full.filter((d) => d.eat.alcohol > 0);
    if (alcDays.length) out.push(`ALCOHOL: ${plural(alcDays.length, "drinking day")}, ${f1(alcDays.reduce((s, d) => s + d.eat.alcohol, 0) / C.STD_DRINK_G)} standard drinks in total (1 = 10 g alcohol), ${plural(alcDays.filter((d) => d.eat.alcohol >= C.HEAVY_DAY_G).length, "heavy day")} (60 g+)`);
    const st = days.filter((d) => d.steps);
    if (st.length) out.push(`STEPS: average ${f0(C.mean(st.map((d) => d.steps)))} per day (${plural(st.length, "day")} with data)`);
  }
  out.push(``, `DAY BY DAY`);
  for (const d of days) {
    const entries = S.log.filter((e) => e.date === d.d).sort((a, b) => (a.time < b.time ? -1 : 1));
    const ses = sessionsByDay()[d.d] || [];
    const w = S.weights.find((x) => x.date === d.d);
    if (!entries.length && !ses.length && !d.steps && !w) continue;
    out.push(``, `${long(d.d)}${S.partial[d.d] ? " (partially logged)" : ""}`);
    if (entries.length) out.push(`  Total: ${f0(d.eat.kcal)} kcal · P ${f0(d.eat.protein)} g · C ${f0(d.eat.carbs)} g · F ${f0(d.eat.fat)} g${d.eat.alcohol ? ` · alcohol ${f0(d.eat.alcohol)} g` : ""} | burned ${f0(d.burn)} kcal → balance ${sgn(d.balance, f0(Math.abs(d.balance)))} kcal`);
    for (const e of entries) out.push(`  ${e.time} ${e.name}${e.mealId ? " (meal)" : ""}, ${amountText(e)}: ${f0(e.kcal)} kcal · P ${f1(e.protein)} · C ${f1(e.carbs)} · F ${f1(e.fat)}${e.alcohol ? ` · alcohol ${f0(e.alcohol)} g` : ""}`);
    for (const s of ses)
      out.push(`  Workout "${s.name}" (${f0(sessionKcal(s))} kcal): ${s.items.map((it) => `${ex[it.exId]?.name || "exercise"} ${it.sets.map((x) => C.describeSet(ex[it.exId]?.kind || "weights", x)).join(", ")}`).join("; ")}`);
    if (d.steps) out.push(`  Steps: ${f0(d.steps)}`);
    if (w) out.push(`  Weigh-in: ${f1(w.kg)} kg`);
  }
  const usedMeals = S.meals.filter((m) => S.log.some((e) => e.mealId === m.id && e.date >= labels[0]));
  if (usedMeals.length) {
    out.push(``, `MEALS I COOKED (ingredients for the whole recipe)`);
    for (const m of usedMeals) {
      const t = mealTotals(m);
      out.push(`- ${m.name}: ${m.items.map((i) => { const f = foodById()[i.foodId]; return f ? `${f1(i.amount)} ${C.UNITS[f.unit].short} ${f.name}` : null; }).filter(Boolean).join(", ")} → ${f0(t.kcal)} kcal total, ${f1(num(m.portions) || 1)} portions${num(m.cookedG) ? `, ${f0(m.cookedG)} g cooked` : ""}`);
    }
  }
  out.push(``, `PLEASE`);
  out.push(`1. Tell me what patterns you see (calories, protein, meal timing, weekdays vs weekends, alcohol).`);
  out.push(`2. Tell me what I'm short on or overdoing (protein, fiber, fruit and vegetables, fats, sugar, alcohol).`);
  out.push(`3. Give me 3–5 concrete changes for next week, with example foods or meals that fit my goal.`);
  out.push(`Keep it short, specific and practical.`);
  return out.join("\n");
}

async function copyAI() {
  const text = aiPrompt(range);
  try {
    await navigator.clipboard.writeText(text);
    toast(`Copied ${range === 365 ? "1 year" : range + " days"} for AI. Paste it into ChatGPT or Claude.`, 3500);
  } catch {
    // clipboard blocked: show the text so it can be copied or shared by hand
    sheet(() => `<h3>Copy for AI</h3><textarea id="ai-text" rows="12" readonly style="font-size:12px;margin-top:8px">${esc(text)}</textarea>
      <div class="btns"><button class="btn primary" data-a="aiSelect">Select all</button>${navigator.share ? `<button class="btn" data-a="aiShare">Share</button>` : ""}</div>`);
  }
}

// ------------------------------------------------------------------ actions

function saveWeightValue(kg) {
  if (!(kg > 20 && kg < 400)) return toast("Enter your weight in kg");
  const w = S.weights.find((x) => x.date === date);
  if (w) w.kg = kg;
  else S.weights.push({ id: uid(), date, kg });
  changed();
  toast(`${f1(kg)} kg saved`);
}
function saveStepsValue(n) {
  if (n > 0) S.steps[date] = Math.round(n);
  else delete S.steps[date];
  changed();
  toast(n > 0 ? `${f0(n)} steps saved` : "Steps cleared");
}

function startWorkout(name, items, templateId = null) {
  if (S.active) {
    view = "train";
    changed();
    toast("Finish or discard the current workout first");
    return false;
  }
  S.active = { id: uid(), date, name, templateId, items, editing: false };
  view = "train";
  changed();
  return true;
}

function finishItems(a) {
  return a.items
    .map((it) => ({ exId: it.exId, sets: it.sets.filter((s) => num(s.reps) > 0 || num(s.min) > 0).map((s) => ({ reps: num(s.reps), kg: num(s.kg), min: num(s.min) })) }))
    .filter((it) => it.sets.length);
}

async function backup() {
  const name = `thor-backup-${C.localISO()}.json`;
  const file = new File([backupJSON()], name, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: name });
    else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    S.lastBackup = C.localISO();
    changed();
    toast("Backup saved");
  } catch (e) {
    if (e.name !== "AbortError") toast("Could not save the backup: " + e.message);
  }
}

async function pasteSteps() {
  let text = "";
  try {
    text = await navigator.clipboard.readText();
  } catch {}
  if (!C.parseSteps(text).length) text = prompt("Paste the steps text from the Shortcut") || "";
  const rows = C.parseSteps(text);
  if (!rows.length) return toast("No steps found in the copied text");
  for (const [d, n] of rows) S.steps[d] = n;
  closeSheet();
  changed();
  toast(`Steps added for ${plural(rows.length, "day")}`);
}

const A = {
  install: async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice.catch(() => {});
    installEvent = null;
    render();
  },
  installLater: () => {
    installLater = true;
    render();
  },
  nav: (d) => {
    if (d.v === "today" && view === "today") date = C.localISO(); // tap Today again: back to today
    view = d.v;
    closeSheet();
    changed();
    resetScroll();
  },
  pickDay: (d) => {
    const dir = d.v < date ? -1 : 1;
    if (d.v === date) return;
    date = d.v;
    changed();
    const m = $("main");
    m.classList.remove("slide-l", "slide-r");
    void m.offsetWidth;
    m.classList.add(dir > 0 ? "slide-l" : "slide-r");
  },
  goToday: () => {
    date = C.localISO();
    changed();
  },
  back,
  closeSheet,
  range: (d) => {
    range = +d.n;
    changed();
  },
  backup,
  copyAI,
  aiSelect: () => {
    const t = $("ai-text");
    t.focus();
    t.setSelectionRange(0, t.value.length);
  },
  aiShare: () => navigator.share({ text: $("ai-text").value }).catch(() => {}),
  togglePartial: () => {
    if (S.partial[date]) delete S.partial[date];
    else S.partial[date] = true;
    changed();
    toast(S.partial[date] ? "Partial day: left out of the maintenance math" : "Full day: counts for the maintenance math", 3200);
  },

  // food log
  addFood: () => {
    pick = { q: "", filter: "all", target: "log" };
    sheet(pickSheet);
  },
  pickFilter: (d) => {
    pick.filter = d.v;
    $("sheet").querySelectorAll("[data-a=pickFilter]").forEach((b) => b.classList.toggle("on", b.dataset.v === d.v));
    $("pf-list").innerHTML = pickList();
    $("pf-list").scrollTop = 0;
  },
  pickFood: (d) => {
    const f = foodById()[d.id];
    if (pick.target === "meal") {
      md.items.push({ foodId: f.id, amount: defaultAmount(f) });
      stack.pop();
      drawSheet(false);
      focusLastIngredient();
      return;
    }
    entry = { date, time: hm(), food: f, amount: defaultAmount(f) };
    sheet(amountSheet);
  },
  pickMeal: (d) => openMealEntry(S.meals.find((m) => m.id === d.id)),
  logFood: (d) => {
    const f = foodById()[d.id];
    stack = [];
    entry = { date, time: hm(), food: f, amount: defaultAmount(f) };
    sheet(amountSheet);
  },
  setAmount: (d) => {
    $("en-amt").value = d.n;
    $("en-calc").innerHTML = amountCalc();
  },
  mealMode: (d) => {
    const m = entry.meal;
    entry.mode = d.v;
    entry.food = mealAsFood(m, d.v);
    entry.amount = d.v === "g" ? Math.round(num(m.cookedG) / (num(m.portions) || 1)) : 1;
    drawSheet(false);
  },
  editEntry: (d) => {
    const e = S.log.find((x) => x.id === d.id);
    const meal = e.mealId && S.meals.find((m) => m.id === e.mealId);
    if (meal) {
      const mode = e.unit === "g" ? "g" : "pc";
      entry = { id: e.id, date: e.date, time: e.time, meal, mode, food: mealAsFood(meal, mode), amount: e.amount };
      return sheet(amountSheet);
    }
    // the food (or meal) is gone: keep the values that were logged
    const k = e.amount ? (C.UNITS[e.unit]?.per ?? 100) / e.amount : 0;
    const f = foodById()[e.foodId] || { id: e.foodId, name: e.name, unit: e.unit, kcal: e.kcal * k, protein: e.protein * k, carbs: e.carbs * k, fat: e.fat * k, alc: (e.alcohol || 0) * k, abv: 0, isMeal: !!e.mealId };
    entry = { id: e.id, date: e.date, time: e.time, food: f, amount: e.amount, mealId: e.mealId };
    sheet(amountSheet);
  },
  saveEntry: () => {
    const amount = num(val("en-amt"));
    if (!amount) return toast("Enter an amount");
    const f = entry.food;
    const p = C.portion(f, amount);
    const mealId = entry.meal?.id ?? entry.mealId ?? null;
    const row = { id: entry.id || uid(), date: entry.date, time: val("en-time") || hm(), foodId: mealId ? null : f.id, mealId, name: f.name, unit: f.unit, amount, ...p };
    S.log = S.log.filter((x) => x.id !== row.id).concat(row);
    closeSheet();
    changed();
    toast(`${entry.id ? "Saved" : "Added"} ${f.name} · ${f0(p.kcal)} kcal`);
  },
  deleteEntry: () => {
    S.log = S.log.filter((x) => x.id !== entry.id);
    closeSheet();
    changed();
    toast("Deleted");
  },

  // meals
  foodCat: (d) => {
    foodCat = d.v;
    document.querySelectorAll("[data-a=foodCat]").forEach((b) => b.classList.toggle("on", b.dataset.v === d.v));
    $("food-list").innerHTML = libraryRows();
    resetScroll();
  },
  foodTab: (d) => {
    foodTab = d.v;
    changed();
    resetScroll();
  },
  newMeal: () => {
    md = { name: "", items: [], portions: 1, cookedG: "" };
    sheet(mealSheet);
  },
  editMeal: (d) => {
    md = JSON.parse(JSON.stringify(S.meals.find((m) => m.id === d.id)));
    sheet(mealSheet);
  },
  mdAdd: () => {
    pick = { q: "", filter: "all", target: "meal" };
    sheet(pickSheet);
  },
  mdRemove: (d) => {
    md.items.splice(+d.i, 1);
    drawSheet(false);
  },
  saveMeal: () => {
    md.name = md.name.trim();
    if (!md.name) return toast("Give the meal a name");
    const items = md.items.filter((i) => foodById()[i.foodId] && num(i.amount) > 0).map((i) => ({ foodId: i.foodId, amount: num(i.amount) }));
    if (!items.length) return toast("Add at least one ingredient with an amount");
    const meal = { id: md.id || uid(), name: md.name, items, portions: num(md.portions) || 1, cookedG: num(md.cookedG) };
    S.meals = S.meals.filter((m) => m.id !== meal.id).concat(meal);
    closeSheet();
    changed();
    toast(`Saved ${meal.name} · ${f0(mealTotals(meal).kcal)} kcal`);
  },
  logMeal: () => {
    A.saveMeal();
    const m = S.meals.find((x) => x.id === md.id) || S.meals.at(-1);
    if (m) openMealEntry(m);
  },
  deleteMeal: () => {
    if (!confirm(`Delete ${md.name}? Meals you already logged stay.`)) return;
    S.meals = S.meals.filter((m) => m.id !== md.id);
    closeSheet();
    changed();
  },

  // food library
  newFood: (d) => {
    const fromPicker = d.log === "1" && stack.length > 0;
    ff = { name: (fromPicker ? pick.q : foodQuery).trim(), unit: "g", kcal: "", protein: "", carbs: "", fat: "", abv: "", thenLog: fromPicker && pick.target === "log", forMeal: fromPicker && pick.target === "meal" };
    sheet(foodFormSheet);
  },
  editFood: (d) => {
    const f = foodById()[d.id];
    ff = { ...f, kcal: f1(f.kcal), protein: f1(f.protein), carbs: f1(f.carbs), fat: f1(f.fat), abv: f.abv ? f1(f.abv) : "" };
    sheet(foodFormSheet);
  },
  ffUnit: (d) => {
    readFF();
    ff.unit = d.u;
    drawSheet(false);
  },
  saveFood: () => {
    readFF();
    const name = ff.name.trim();
    if (!name) return toast("Name is required");
    const abv = ff.unit === "ml" ? Math.min(100, num(ff.abv)) : 0;
    const macros = { protein: num(ff.protein), carbs: num(ff.carbs), fat: num(ff.fat) };
    const kcal = num(ff.kcal) || 4 * macros.protein + 4 * macros.carbs + 9 * macros.fat + abv * C.ETHANOL_G_PER_ML * 7;
    if (!kcal) return toast("Enter kcal or macros");
    const food = { id: ff.id || uid(), name, unit: ff.unit, kcal, ...macros, abv };
    S.foods = S.foods.filter((x) => x.id !== food.id).concat(food);
    memo = {};
    save();
    toast(`Saved ${name}`);
    if (ff.forMeal) {
      md.items.push({ foodId: food.id, amount: defaultAmount(food) });
      stack.pop(); // food form
      stack.pop(); // ingredient picker
      drawSheet(false);
      focusLastIngredient();
      return;
    }
    if (ff.thenLog) {
      entry = { date, time: hm(), food, amount: defaultAmount(food) };
      stack = [];
      sheet(amountSheet);
      render();
      return;
    }
    closeSheet();
    changed();
  },
  deleteFood: () => {
    const used = S.meals.filter((m) => m.items.some((i) => i.foodId === ff.id));
    if (used.length) return toast(`Used in ${used.map((m) => m.name).join(", ")}. Remove it there first.`, 3500);
    if (!confirm(`Delete ${ff.name}? Food you already logged stays.`)) return;
    S.foods = S.foods.filter((x) => x.id !== ff.id);
    closeSheet();
    changed();
  },

  // body
  editSteps: () => sheet(stepsSheet),
  saveStepsSheet: () => {
    saveStepsValue(num(val("sh-steps")));
    closeSheet();
  },
  saveSteps: () => saveStepsValue(num(val("st"))),
  pasteSteps,
  editWeight: () => sheet(weightSheet),
  saveWeightSheet: () => {
    const kg = num(val("sh-kg"));
    if (kg > 20 && kg < 400) closeSheet();
    saveWeightValue(kg);
  },
  saveWeight: () => saveWeightValue(num(val("bw"))),
  deleteWeight: (d) => {
    const w = S.weights.find((x) => x.id === d.id);
    if (!w || !confirm(`Delete ${f1(w.kg)} kg on ${dateLabel(w.date)}?`)) return;
    S.weights = S.weights.filter((x) => x.id !== d.id);
    changed();
  },

  // training
  startEmpty: () => {
    if (!startWorkout("Workout", [])) return;
    exPick = { q: "", target: "workout" };
    sheet(exPickSheet);
  },
  startTemplate: (d) => {
    const t = S.templates.find((x) => x.id === d.id);
    closeSheet();
    const items = t.items
      .filter((i) => exById()[i.exId])
      .map((i) => {
        const last = lastSets(i.exId);
        const n = Math.max(1, Math.round(num(i.sets)) || last?.length || 3);
        const plan = { reps: i.reps || "", kg: i.kg || "", min: i.min || "" };
        return { exId: i.exId, sets: Array.from({ length: n }, (_, j) => blankSetFrom(last?.[j] || last?.at(-1) || plan)) };
      });
    startWorkout(t.name, items, t.id);
  },
  openSession: (d) => {
    if (S.active) {
      view = "train";
      changed();
      return toast("Finish or discard the current workout first");
    }
    const s = S.sessions.find((x) => x.id === d.id);
    S.active = { ...JSON.parse(JSON.stringify(s)), editing: true };
    view = "train";
    changed();
  },
  wAddEx: () => {
    exPick = { q: "", target: "workout" };
    sheet(exPickSheet);
  },
  pickEx: (d) => {
    if (exPick.target === "template") {
      const e = exById()[d.id];
      tpl.items.push({ exId: d.id, sets: 3, reps: e.kind === "time" ? "" : 10, kg: "", min: e.kind === "time" ? 20 : "" });
      stack.pop();
      if (stack.at(-1) !== templateSheet) stack.push(templateSheet);
      drawSheet(false);
      return;
    }
    const last = lastSets(d.id, S.active.id);
    S.active.items.push({ exId: d.id, sets: last ? last.map(blankSetFrom) : [blankSetFrom(null)] });
    closeSheet();
    changed();
  },
  wAddSet: (d) => {
    const sets = S.active.items[+d.i].sets;
    sets.push(blankSetFrom(sets.at(-1)));
    changed();
  },
  wRemoveSet: (d) => {
    S.active.items[+d.i].sets.splice(+d.j, 1);
    if (!S.active.items[+d.i].sets.length) S.active.items.splice(+d.i, 1);
    changed();
  },
  wRemoveEx: (d) => {
    S.active.items.splice(+d.i, 1);
    changed();
  },
  wFinish: () => {
    const a = S.active;
    const items = finishItems(a);
    if (!items.length) return toast("Fill in at least one set");
    const ses = { id: a.id, date: a.date, name: a.name.trim() || "Workout", templateId: a.templateId || null, items };
    S.sessions = S.sessions.filter((s) => s.id !== a.id).concat(ses);
    const prs = C.newRecords(ses, S.sessions, exById());
    S.active = null;
    changed();
    toast(prs.length ? `New record! ${prs.join(" · ")}` : `Saved · ${f0(sessionKcal(ses))} kcal`, prs.length ? 4500 : 2400);
  },
  wCancel: () => {
    S.active = null;
    changed();
  },
  wDelete: () => {
    if (!confirm("Delete this workout?")) return;
    S.sessions = S.sessions.filter((s) => s.id !== S.active.id);
    S.active = null;
    changed();
  },
  wDiscard: () => {
    if (S.active.items.some((i) => i.sets.some((s) => num(s.reps) || num(s.min))) && !confirm("Discard this workout?")) return;
    S.active = null;
    changed();
  },
  wSaveTemplate: () => {
    const a = S.active;
    if (!a.items.length) return toast("Add exercises first");
    const items = a.items.map((it) => {
      const s = it.sets.at(-1) || {};
      return { exId: it.exId, sets: it.sets.length, reps: s.reps || "", kg: s.kg || "", min: s.min || "" };
    });
    const name = a.name.trim() || "Workout";
    const ex = S.templates.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (ex) ex.items = items;
    else S.templates.push({ id: uid(), name, items });
    a.templateId ||= ex?.id;
    changed();
    toast(`Saved to My workouts: ${name}`);
  },
  showStrength: (d) => {
    strengthEx = d.id;
    view = "stats";
    changed();
  },

  newTemplate: () => {
    tpl = { name: "", items: [] };
    sheet(templateSheet);
  },
  editTemplate: (d) => {
    tpl = JSON.parse(JSON.stringify(S.templates.find((x) => x.id === d.id)));
    sheet(templateSheet);
  },
  tplAddEx: () => {
    exPick = { q: "", target: "template" };
    sheet(exPickSheet);
  },
  tplRemove: (d) => {
    tpl.items.splice(+d.i, 1);
    drawSheet(false);
  },
  saveTemplate: () => {
    tpl.name = tpl.name.trim();
    if (!tpl.name) return toast("Give it a name");
    if (!tpl.items.length) return toast("Add at least one exercise");
    tpl.id ||= uid();
    S.templates = S.templates.filter((t) => t.id !== tpl.id).concat(tpl);
    closeSheet();
    changed();
    toast(`Saved ${tpl.name}`);
  },
  deleteTemplate: () => {
    if (!confirm(`Delete ${tpl.name}? Past workouts stay.`)) return;
    S.templates = S.templates.filter((t) => t.id !== tpl.id);
    closeSheet();
    changed();
  },

  trainTab: (d) => {
    trainTab = d.v;
    changed();
    resetScroll();
  },
  newExercise: (d) => {
    xf = { name: exPick.q && d.pick ? exPick.q.trim() : "", kind: d.k || "weights", met: "", thenPick: d.pick === "1" };
    sheet(exFormSheet);
  },
  editExercise: (d) => {
    xf = { ...exById()[d.id] };
    sheet(exFormSheet);
  },
  xfKind: (d) => {
    xf.name = val("xf-name");
    xf.met = val("xf-met");
    xf.kind = d.v;
    drawSheet(false);
  },
  saveExercise: () => {
    const name = val("xf-name").trim();
    if (!name) return toast("Name is required");
    const e = { id: xf.id || uid(), name, kind: xf.kind, met: num(val("xf-met")) || C.DEFAULT_MET[xf.kind] };
    S.exercises = S.exercises.filter((x) => x.id !== e.id).concat(e);
    memo = {};
    save();
    if (xf.thenPick) {
      stack.pop();
      A.pickEx({ id: e.id });
    } else {
      closeSheet();
      changed();
    }
    toast(`Saved ${name}`);
  },
  deleteExercise: () => {
    const used = S.sessions.filter((s) => s.items.some((i) => i.exId === xf.id)).length;
    if (used) return toast(`Used in ${plural(used, "workout")}, so it can't be deleted`);
    if (!confirm(`Delete ${xf.name}?`)) return;
    S.exercises = S.exercises.filter((x) => x.id !== xf.id);
    S.templates.forEach((t) => (t.items = t.items.filter((i) => i.exId !== xf.id)));
    closeSheet();
    changed();
  },

  // settings
  setSex: (d) => {
    S.profile.sex = d.v;
    S.profile.set = true;
    changed();
  },
  setPhase: (d) => {
    // each goal keeps its own rate, so Lose → Maintain → Lose brings your rate back
    const g = S.goal;
    g.rates ||= {};
    if (g.phase !== "maintain") g.rates[g.phase] = g.rate;
    g.phase = d.v;
    g.rate = g.rates[d.v] ?? C.PHASES[d.v].rate;
    changed();
  },
  setStyle: (d) => {
    S.style = d.v;
    S.theme = STYLES[d.v].theme;
    applyTheme(S.theme);
    changed();
  },
  setTheme: (d) => {
    S.theme = d.v;
    applyTheme(d.v);
    changed();
  },
  restorePick: () => $("restore-file").click(),
  wipe: () => {
    if (!confirm("Delete ALL your data on this phone? This can't be undone.")) return;
    if (!confirm("Really? Save a backup first if you're not sure.")) return;
    resetAll();
    applyTheme(S.theme);
    view = "today";
    changed();
  },
};

// ------------------------------------------------------------------ events

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (!el || !A[el.dataset.a]) return;
  e.preventDefault();
  A[el.dataset.a](el.dataset, el, e);
});

const IN = {
  foodSearch: (el) => {
    foodQuery = el.value;
    window.scrollTo(0, 0);
    $("food-list").innerHTML = libraryRows();
  },
  pickSearch: (el) => {
    pick.q = el.value;
    $("pf-list").innerHTML = pickList();
    $("pf-list").scrollTop = 0;
  },
  exSearch: (el) => {
    exPick.q = el.value;
    $("xp-list").innerHTML = exPickList();
    $("xp-list").scrollTop = 0;
  },
  amountCalc: () => ($("en-calc").innerHTML = amountCalc()),
  wName: (el) => {
    S.active.name = el.value;
    save();
  },
  wSet: (el) => {
    S.active.items[+el.dataset.i].sets[+el.dataset.j][el.dataset.k] = el.value;
    save();
    $("w-kcal").textContent = f0(C.sessionKcal({ items: finishItems(S.active) }, exById(), weightAt(S.active.date)));
  },
  tplName: (el) => (tpl.name = el.value),
  mdName: (el) => (md.name = el.value),
  mdAmt: (el) => {
    const i = +el.dataset.i;
    md.items[i].amount = el.value;
    const f = foodById()[md.items[i].foodId];
    if (f && $("md-k" + i)) $("md-k" + i).textContent = f0(C.portion(f, num(el.value)).kcal);
    $("md-total").innerHTML = mealTotalHtml();
  },
  mdField: (el) => {
    md[el.dataset.k] = el.value;
    $("md-total").innerHTML = mealTotalHtml();
  },
  tplField: (el) => (tpl.items[+el.dataset.i][el.dataset.k] = el.value),
};
document.addEventListener("input", (e) => IN[e.target.dataset.in]?.(e.target));

const CH = {
  profile: (el) => {
    S.profile[el.dataset.k] = num(el.value);
    S.profile.set = true;
    changed();
  },
  goal: (el) => {
    if (el.dataset.k === "fatPct" && !el.value.trim()) { delete S.goal.fatPct; return changed(); } // back to the default 25 %
    S.goal[el.dataset.k] = num(el.value);
    if (el.dataset.k === "rate" && S.goal.phase !== "maintain") (S.goal.rates ||= {})[S.goal.phase] = S.goal.rate;
    changed();
  },
  target: (el) => {
    const g = S.goal;
    const t = ((g.targets ||= {})[g.phase] ||= {});
    const v = Math.round(num(el.value) * 10) / 10 || null;
    if (el.dataset.k === "kg") {
      t.kg = v;
      if (v && !t.start) { t.start = Math.round(coach().kg * 10) / 10; t.date = C.localISO(); }
    } else {
      t.start = v;
      t.date = null; // a start you typed in can be from any day
    }
    changed();
  },
  restore: async (el) => {
    const file = el.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (!confirm("Replace all data on this phone with this backup?")) return;
      restore(text);
      applyTheme(S.theme);
      view = "today";
      changed();
      toast("Backup restored");
    } catch (err) {
      toast(err.message);
    }
  },
};
document.addEventListener("change", (e) => CH[e.target.dataset.ch]?.(e.target));

document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.tagName === "INPUT") {
    const map = { "en-amt": "saveEntry", "sh-steps": "saveStepsSheet", "sh-kg": "saveWeightSheet", bw: "saveWeight", st: "saveSteps" };
    if (map[e.target.id]) {
      e.preventDefault();
      A[map[e.target.id]]();
    }
  }
  if (e.key === "Escape" && stack.length) closeSheet();
});

// When the app comes back after midnight, move "today" along.
let lastToday = C.localISO();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") return flush();
  const t = C.localISO();
  if (t !== lastToday) {
    if (date === lastToday) date = t;
    lastToday = t;
    changed();
  }
});
window.addEventListener("pagehide", flush);

// Keep sheets above the on-screen keyboard: iOS doesn't shrink the page for it,
// so measure the visible area and move the sheet up by the keyboard's height.
function fitKeyboard() {
  const v = window.visualViewport;
  if (!v) return;
  const kb = Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop));
  const r = document.documentElement.style;
  r.setProperty("--kb", kb + "px");
  r.setProperty("--vvh", Math.round(v.height) + "px");
  document.body.classList.toggle("kb", kb > 80);
}
window.visualViewport?.addEventListener("resize", fitKeyboard);
window.visualViewport?.addEventListener("scroll", fitKeyboard);
fitKeyboard();

// iOS can leave the fixed bars out of place after the keyboard closes or the page gets
// shorter. Scrolling to a valid position makes it put them back.
function resetScroll(top = 0) {
  window.scrollTo(0, top);
  requestAnimationFrame(() => window.scrollTo(0, Math.min(top, document.documentElement.scrollHeight - window.innerHeight)));
}
document.addEventListener("focusout", () => {
  setTimeout(() => {
    if (document.activeElement?.matches?.("input, select, textarea")) return; // moved to another field
    fitKeyboard();
    resetScroll(Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight)));
  }, 120);
});

// A focused field inside a sheet scrolls into the visible part (not under the keyboard).
document.addEventListener("focusin", (e) => {
  const el = e.target;
  if (!el.matches?.("#sheet input, #sheet select")) return;
  setTimeout(() => {
    fitKeyboard();
    if (!$("sheet").classList.contains("tall")) el.scrollIntoView({ block: "nearest" });
  }, 300);
});

// ------------------------------------------------------------------ start

bindCharts();
await load();
if (!STYLES[S.style]) S.style = "ink";
applyTheme(S.theme);
render();
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
