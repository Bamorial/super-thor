// thor: food, training, weight and steps. Everything stays on this phone.
import * as C from "./calc.js";
import { S, load, save, flush, uid, backupJSON, restore, resetAll } from "./store.js";
import { chart } from "./chart.js";
import { THEMES, applyTheme } from "./themes.js";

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
const col = (k) => (THEMES[S.theme] || THEMES["dark-plus"])[k];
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

/** Maintenance (measured from your data when possible) and today's targets. */
function coach() {
  return once("coach", () => {
    const today = C.localISO();
    const y = C.addDays(today, -1);
    const win = C.daysBack(y, 21);
    const measured = C.measuredMaintenance(
      win.map((d) => ({ date: d, kcal: day(d).eat.kcal, complete: day(d).complete })),
      weightsAsc().filter((w) => w.date >= win[0] && w.date <= y)
    );
    const formula = C.mean(C.daysBack(y, 14).map((d) => day(d).burn));
    const maintenance = measured ? measured.kcal : formula;
    const kg = trendAsc().at(-1)?.trend ?? weightAt(today);
    return { measured, formula, maintenance, kg, target: C.targetKcal(maintenance, kg, S.goal.phase, S.goal.rate, S.profile.sex), protein: (S.goal.protein || 1.8) * kg };
  });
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
const amountText = (e) => `${f1(e.amount)} ${e.unit === "pc" ? (e.amount === 1 ? "pc" : "pcs") : e.unit}`;

// ------------------------------------------------------------------ rendering

const INFO = {
  weight: "Dots are your weigh-ins. The line is your trend: a smoothed average that ignores daily water swings. Judge progress by the line, not by single dots.",
  inout: "Bars: what you ate. Line: what you burned (resting + steps + training). Bars below the line mean a deficit.",
  balance: "Eaten minus burned for each day. Green below zero = deficit (losing). Red above zero = surplus (gaining). Days you didn't log, or marked as partial, are left out.",
  change: "Dashed: the weight your deficit should have cost (7700 kcal ≈ 1 kg). Solid: how your trend weight really moved. If they drift apart, your logging or the burn estimate is off. The measured maintenance corrects for that.",
  protein: "Protein per day. The dashed line is your target (g per kg of body weight). Hitting it most days keeps your muscle while you lose fat.",
  alcohol: "Grams of pure alcohol per day. 10 g = 1 standard drink. Red bars are heavy days (60 g or more). Alcohol has 7 kcal per gram and is counted in your calories.",
  steps: "Steps per day. Dashed line: your average for the period. Each 1000 steps adds about 0.5 kcal per kg of body weight to your burn.",
  training: "kcal burned by workouts, from your body weight with the sets, reps and minutes you logged.",
  strength: "Your best set in each workout. Weights: estimated 1-rep max, kg × (1 + reps / 30). Bodyweight: most reps. Cardio: longest time. A rising line means you're getting stronger.",
};
const info = (k) => `<details class="info"><summary>ⓘ</summary><p>${INFO[k]}</p></details>`;

function chartBox(title, head, svg, legend, infoKey) {
  return `<div class="chart-box"><div class="head"><span class="t">${title}</span><b>${head}</b></div>${svg}
    ${legend ? `<div class="legend">${legend.map(([c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}</div>` : ""}${infoKey ? info(infoKey) : ""}</div>`;
}

function render() {
  for (const b of document.querySelectorAll("nav button")) b.classList.toggle("on", b.dataset.v === view);
  const t = C.localISO();
  $("date").innerHTML = `${dateLabel(date)}${date === t ? `<small>${new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</small>` : ""}`;
  $("main").innerHTML = VIEWS[view]();
  $("main").className = view === "food" ? "searching" : "";
}

function macro(name, g, target, color, eaten) {
  const pct = target ? (g / target) * 100 : eaten > 0 ? ((g * (name === "Fat" ? 9 : 4)) / eaten) * 100 : 0;
  return `<div><small>${name}</small><b>${f0(g)}<span class="muted" style="font-weight:400;font-size:13px">${target ? ` / ${f0(target)}` : ""} g</span></b>
    <div class="bar"><i style="width:${Math.min(100, pct)}%;background:var(--${color})"></i></div></div>`;
}

const VIEWS = {
  today() {
    const d = day(date), c = coach();
    const left = c.target - d.eat.kcal;
    let h = "";
    if (S.active) h += `<button class="banner" data-a="nav" data-v="train"><span>Workout in progress</span><span>Open ›</span></button>`;
    if (!S.profile.set || !S.weights.length) h += `<button class="banner" data-a="${S.profile.set ? "editWeight" : "nav"}" data-v="settings"><span>${S.profile.set ? "Add your weight" : "Set your age, height and sex"}</span><span>›</span></button>`;
    if (needsBackup()) h += `<button class="banner warn" data-a="backup"><span>Back up your data</span><span>Save file ›</span></button>`;
    h += `<div class="big3"><div><b>${f0(d.eat.kcal)}</b><span>Eaten</span></div><div><b>${f0(d.burn)}</b><span>Burned</span></div>
      <div><b class="${left < 0 ? "bad" : "good"}">${f0(Math.abs(left))}</b><span>${left < 0 ? "Over goal" : "Left"}</span></div></div>
      <div class="bar"><i style="width:${Math.min(100, (d.eat.kcal / c.target) * 100)}%;background:var(--${left < 0 ? "bad" : "good"})"></i></div>
      <div class="small muted" style="margin:6px 0 12px">Goal ${f0(c.target)} kcal · ${C.PHASES[S.goal.phase].label.toLowerCase()}</div>`;
    const alc = d.eat.alcohol;
    h += `<div class="card"><div class="macros">${macro("Protein", d.eat.protein, c.protein, "p")}${macro("Carbs", d.eat.carbs, 0, "c", d.eat.kcal)}${macro("Fat", d.eat.fat, 0, "f", d.eat.kcal)}</div>
      ${alc > 0 ? `<div class="kv total"><span>Alcohol</span><span class="${alc >= C.HEAVY_DAY_G ? "bad" : "warn"}">${f0(alc)} g · ${f1(alc / C.STD_DRINK_G)} drinks · ${f0(alc * 7)} kcal</span></div>` : ""}</div>`;

    const entries = S.log.filter((e) => e.date === date).sort((a, b) => (a.time < b.time ? -1 : 1));
    h += `<h2><span class="grow">Food</span>${entries.length ? `<button data-a="togglePartial">${S.partial[date] ? "◐ partial day" : "● full day"}</button>` : ""}<button data-a="addFood">+ Add</button></h2>`;
    h += entries.length
      ? `<div class="list">${entries.map((e) => `<button class="item" data-a="editEntry" data-id="${e.id}"><div class="grow"><div class="t ellipsis">${esc(e.name)}</div><div class="s">${amountText(e)} · ${e.time}</div></div><div class="k">${f0(e.kcal)}</div></button>`).join("")}</div>`
      : `<div class="list"><button class="empty" style="width:100%" data-a="addFood">Nothing logged. Tap to add food.</button></div>`;

    const ses = sessionsByDay()[date] || [];
    h += `<h2><span class="grow">Training</span><button data-a="startEmpty">+ Start</button></h2><div class="list">`;
    h += ses.length
      ? ses.map((s) => `<button class="item" data-a="openSession" data-id="${s.id}"><div class="grow"><div class="t">${esc(s.name)}</div><div class="s">${plural(s.items.reduce((n, i) => n + i.sets.length, 0), "set")}</div></div><div class="k">${f0(sessionKcal(s))}</div></button>`).join("")
      : `<div class="empty">No workout.</div>`;
    h += `</div>`;

    const w = S.weights.find((x) => x.date === date);
    h += `<h2>Body</h2><div class="list">
      <button class="item" data-a="editSteps"><div class="grow"><div class="t">Steps</div><div class="s">${f0(d.stepK)} kcal</div></div><div class="k">${d.steps ? f0(d.steps) : "—"}</div></button>
      <button class="item" data-a="editWeight"><div class="grow"><div class="t">Weight</div><div class="s">${trendAt(date) ? `trend ${f1(trendAt(date))} kg` : "used for every calculation"}</div></div><div class="k">${w ? f1(w.kg) + " kg" : "—"}</div></button></div>`;

    h += `<h2>Burned</h2><div class="card">
      <div class="kv"><span>Resting (${f0(C.bmr(S.profile, d.kg))} × ${S.profile.activity})</span><span>${f0(d.rest)}</span></div>
      <div class="kv"><span>Steps</span><span>${f0(d.stepK)}</span></div>
      <div class="kv"><span>Training</span><span>${f0(d.train)}</span></div>
      <div class="kv total"><span>${d.balance <= 0 ? "Deficit" : "Surplus"}</span><span class="${d.balance <= 0 ? "good" : "bad"}">${sgn(d.balance, f0(Math.abs(d.balance)))} kcal</span></div></div>`;
    const est = [["Today", balanceKg(date, 1)], ["7 days", balanceKg(date, 7)], ["30 days", balanceKg(date, 30)]];
    h += `<div class="est">${est.map(([l, e]) => `<div><span>${l}</span><b class="${e.kg >= 0 ? "good" : "bad"}">${sgn(-e.kg, f2(Math.abs(e.kg)))} kg</b><small>${e.days ? `from ${plural(e.days, "day")}` : "no full days"}</small></div>`).join("")}</div>
      <div class="tiny muted">Weight change your calorie balance should cause (7700 kcal ≈ 1 kg).</div>`;
    return h;
  },

  food() {
    const q = foodQuery.trim().toLowerCase();
    const foods = S.foods.filter((f) => !q || q.split(/\s+/).every((w) => f.name.toLowerCase().includes(w))).sort((a, b) => a.name.localeCompare(b.name));
    return `<div class="search"><div class="inline"><input id="fq" placeholder="Search your foods" value="${esc(foodQuery)}" data-in="foodSearch" autocomplete="off"><button class="btn primary" data-a="newFood">+ New</button></div></div>
      <div class="list" id="food-list">${foodRows(foods, "editFood")}</div>
      <div class="tiny muted">${plural(S.foods.length, "food")}. Values are per 100 g, per 100 ml or per piece.</div>`;
  },

  train() {
    if (S.active) return workoutView();
    const ex = exById();
    let h = `<button class="btn primary" data-a="startEmpty" style="margin-top:0">Start empty workout</button>`;
    h += `<h2><span class="grow">My workouts</span><button data-a="newTemplate">+ New</button></h2><div class="list">`;
    h += S.templates.length
      ? S.templates.map((t) => `<div class="item"><button class="grow" style="text-align:left" data-a="startTemplate" data-id="${t.id}"><div class="t">${esc(t.name)}</div><div class="s ellipsis">${esc(t.items.map((i) => ex[i.exId]?.name).filter(Boolean).join(" · ") || "no exercises")}</div></button><button class="side" data-a="editTemplate" data-id="${t.id}">Edit</button></div>`).join("")
      : `<button class="empty" style="width:100%" data-a="newTemplate">Make a workout once (e.g. Push day), then start it with one tap.</button>`;
    h += `</div>`;

    const hist = [...S.sessions].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12);
    h += `<h2>History</h2><div class="list">${hist.length ? hist.map((s) => `<button class="item" data-a="openSession" data-id="${s.id}"><div class="grow"><div class="t">${esc(s.name)}</div><div class="s">${dateLabel(s.date)} · ${plural(s.items.reduce((n, i) => n + i.sets.length, 0), "set")}</div></div><div class="k">${f0(sessionKcal(s))} kcal</div></button>`).join("") : `<div class="empty">Finished workouts show up here.</div>`}</div>`;

    const recs = allRecords();
    h += `<h2>Records</h2><div class="list">${recs.length ? recs.map(({ e, r }) => `<button class="item" data-a="showStrength" data-id="${e.id}"><div class="grow"><div class="t">${esc(e.name)}</div><div class="s">${dateLabel(r.best.date)}${e.kind === "weights" ? ` · est. 1RM ${f1(r.best.value)} kg` : ""}</div></div><div class="k">${C.describeSet(e.kind, r.best.set)}</div></button>`).join("") : `<div class="empty">Your best sets show up here.</div>`}</div>`;

    h += `<h2><span class="grow">Exercises</span><button data-a="newExercise">+ New</button></h2><div class="list">${S.exercises
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => `<button class="item" data-a="editExercise" data-id="${e.id}"><div class="grow"><div class="t">${esc(e.name)}</div><div class="s">${C.KINDS[e.kind].label} · ${C.KINDS[e.kind].hint}</div></div><div class="s">MET ${f1(e.met || C.DEFAULT_MET[e.kind])}</div></button>`)
      .join("")}</div>`;
    return h;
  },

  body() {
    const w = S.weights.find((x) => x.date === date);
    const tr = trendAsc();
    const t = tr.at(-1);
    const weekAgo = trendAt(C.addDays(C.localISO(), -7));
    let h = `<h2>Weight · ${dateLabel(date)}</h2>
      <div class="inline"><input id="bw" inputmode="decimal" placeholder="${t ? f1(t.kg) : "kg"}" value="${w ? f1(w.kg) : ""}"><button class="btn primary" data-a="saveWeight">Save</button></div>`;
    if (t) h += `<div class="small muted" style="margin:8px 0">Trend ${f1(t.trend)} kg${weekAgo != null && tr.length > 2 ? ` · ${sgn(t.trend - weekAgo, f2(Math.abs(t.trend - weekAgo)))} kg in 7 days` : ""}</div>`;
    const labels = C.daysBack(C.localISO(), 60);
    const byDate = Object.fromEntries(S.weights.map((x) => [x.date, x.kg]));
    h += chartBox("Last 60 days", t ? `${f1(t.trend)} kg` : "", chart({ labels, series: [{ type: "dots", values: labels.map((d) => byDate[d] ?? null), color: col("muted") }, { type: "line", values: labels.map((d) => (d >= (weightsAsc()[0]?.date ?? "9") ? trendAt(d) : null)), color: col("accent") }], fmt: f1 }), [[col("muted"), "weigh-ins"], [col("accent"), "trend"]], "weight");
    const recent = [...S.weights].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 6);
    if (recent.length) h += `<div class="list">${recent.map((x) => `<button class="item" data-a="deleteWeight" data-id="${x.id}"><div class="grow">${dateLabel(x.date)}</div><div class="k">${f1(x.kg)} kg</div><span class="muted">✕</span></button>`).join("")}</div>`;

    h += `<h2>Steps · ${dateLabel(date)}</h2>
      <div class="inline"><input id="st" inputmode="numeric" placeholder="steps" value="${S.steps[date] || ""}"><button class="btn primary" data-a="saveSteps">Save</button></div>
      <button class="btn" data-a="pasteSteps">Paste steps from Health</button>`;
    const sl = C.daysBack(C.localISO(), 14);
    const sv = sl.map((d) => S.steps[d] || null);
    const avg = C.mean(sv.filter(Boolean));
    h += `<div style="margin-top:10px">${chartBox("Last 14 days", avg ? `avg ${f0(avg)}` : "", chart({ labels: sl, series: [{ type: "bar", values: sv, color: col("accent") }], refs: avg ? [{ value: avg, color: col("muted") }] : [], fmt: (v) => (v >= 1000 ? f1(v / 1000) + "k" : f0(v)) }), null, "steps")}</div>`;
    h += `<details class="box"><summary>Get steps from Apple Health</summary><ol>
      <li>Open <b>Shortcuts</b> → <b>+</b> → name it <b>thor steps</b>.</li>
      <li>Add <b>Find Health Samples</b>: Type is <b>Steps</b>, Start Date is <b>in the last 7 days</b>, Group By <b>Day</b>.</li>
      <li>Add <b>Repeat with Each</b> (Health Samples). Inside it add <b>Format Date</b> (Repeat Item → Start Date, Custom <code>yyyy-MM-dd</code>) and <b>Text</b>: Formatted Date, a space, Repeat Item → Value.</li>
      <li>After End Repeat add <b>Combine Text</b> (Repeat Results, New Lines) and <b>Copy to Clipboard</b>.</li>
      <li>Run it, open thor and tap <b>Paste steps from Health</b>. The last 7 days are filled in.</li></ol></details>`;
    return h;
  },

  stats() {
    const labels = C.daysBack(C.localISO(), range);
    const days = labels.map(day);
    const c = coach();
    let h = `<div class="chips" style="margin-top:0">${[7, 30, 90, 365].map((n) => `<button class="chip ${range === n ? "on" : ""}" data-a="range" data-n="${n}">${n === 365 ? "1 year" : n + " days"}</button>`).join("")}</div>`;
    h += `<div class="card"><div class="kv"><span>Maintenance</span><span>${f0(c.maintenance)} kcal <span class="muted">${c.measured ? "measured" : "estimated"}</span></span></div>
      ${c.measured ? `<div class="kv"><span>Weight trend</span><span>${sgn(c.measured.kgPerWeek, f2(Math.abs(c.measured.kgPerWeek)))} kg/week</span></div>` : `<div class="tiny muted">Log full days and weigh in a few times a week. After about 2–3 weeks thor measures your real maintenance.</div>`}
      <div class="kv total"><span>Daily goal</span><span>${f0(c.target)} kcal · ${f0(c.protein)} g protein</span></div>
      <button class="link" data-a="nav" data-v="settings" style="margin-top:6px">Change goal ›</button></div>`;

    h += `<div class="charts">`;
    const wBy = Object.fromEntries(S.weights.map((x) => [x.date, x.kg]));
    const first = weightsAsc()[0]?.date ?? "9";
    const trendVals = labels.map((d) => (d >= first ? trendAt(d) : null));
    const tv = trendVals.filter((v) => v != null);
    h += chartBox("Weight", tv.length ? `${f1(tv.at(-1))} kg` : "", chart({ labels, series: [{ type: "dots", values: labels.map((d) => wBy[d] ?? null), color: col("muted") }, { type: "line", values: trendVals, color: col("accent") }], fmt: f1 }), [[col("muted"), "weigh-ins"], [col("accent"), "trend"]], "weight");

    const eaten = days.map((x) => (x.logged ? x.eat.kcal : null));
    h += chartBox("Eaten vs burned", "", chart({ labels, series: [{ type: "bar", values: eaten, color: col("c") }, { type: "line", values: days.map((x) => x.burn), color: col("good") }] }), [[col("c"), "eaten"], [col("good"), "burned"]], "inout");

    const bal = days.map((x) => (x.logged ? x.balance : null));
    const balSum = bal.reduce((s, v) => s + (v || 0), 0);
    h += chartBox("Daily balance", `${sgn(balSum, f0(Math.abs(balSum)))} kcal`, chart({ labels, series: [{ type: "bar", values: bal, colorFn: (v) => (v <= 0 ? col("good") : col("bad")) }] }), null, "balance");

    let cum = 0;
    const estLine = days.map((x) => (cum += x.logged ? x.balance / C.KCAL_PER_KG : 0));
    const t0 = tv[0];
    const real = trendVals.map((v) => (v != null && t0 != null ? v - t0 : null));
    h += chartBox("Expected vs real change", `${sgn(cum, f2(Math.abs(cum)))} kg`, chart({ labels, series: [{ type: "line", values: estLine, color: col("warn"), dash: true }, { type: "line", values: real, color: col("accent") }], fmt: f1 }), [[col("warn"), "from calories"], [col("accent"), "real trend"]], "change");

    const prot = days.map((x) => (x.logged ? x.eat.protein : null));
    h += chartBox("Protein", `avg ${f0(C.mean(prot.filter((v) => v != null)))} g`, chart({ labels, series: [{ type: "bar", values: prot, color: col("p") }], refs: [{ value: c.protein, color: col("text") }] }), null, "protein");

    const alc = days.map((x) => x.eat.alcohol || null);
    const alcSum = alc.reduce((s, v) => s + (v || 0), 0);
    h += chartBox("Alcohol", `${f1(alcSum / C.STD_DRINK_G)} drinks`, chart({ labels, series: [{ type: "bar", values: alc, colorFn: (v) => (v >= C.HEAVY_DAY_G ? col("bad") : col("warn")) }], refs: [{ value: C.HEAVY_DAY_G, color: col("bad") }] }), null, "alcohol");

    const st = days.map((x) => x.steps || null);
    const sAvg = C.mean(st.filter(Boolean));
    h += chartBox("Steps", sAvg ? `avg ${f0(sAvg)}` : "", chart({ labels, series: [{ type: "bar", values: st, color: col("accent") }], refs: sAvg ? [{ value: sAvg, color: col("muted") }] : [], fmt: (v) => (v >= 1000 ? f1(v / 1000) + "k" : f0(v)) }), null, "steps");

    const tr = days.map((x) => x.train || null);
    h += chartBox("Training", `${f0(tr.reduce((s, v) => s + (v || 0), 0))} kcal`, chart({ labels, series: [{ type: "bar", values: tr, color: col("good") }] }), null, "training");
    h += `</div>`;

    const recs = allRecords();
    if (recs.length) {
      const sel = recs.find((x) => x.e.id === strengthEx) || recs[0];
      const hist = sel.r.history.filter((x) => x.date >= labels[0]);
      const unit = sel.e.kind === "weights" ? " kg" : sel.e.kind === "time" ? " min" : " reps";
      h += `<h2>Strength</h2><div class="chips">${recs.map(({ e }) => `<button class="chip ${e.id === sel.e.id ? "on" : ""}" data-a="showStrength" data-id="${e.id}">${esc(e.name)}</button>`).join("")}</div>`;
      const vals = hist.map((x) => (sel.e.kind === "bodyweight" ? +x.set.reps || 0 : x.value));
      h += chartBox(sel.e.name, `best ${C.describeSet(sel.e.kind, sel.r.best.set)}`, hist.length ? chart({ labels: hist.map((x) => x.date), series: [{ type: "line", values: vals, color: col("p") }, { type: "dots", values: vals, color: col("p"), r: 2.5 }], fmt: (v) => f0(v) + (unit === " kg" ? "" : "") }) : `<div class="nodata">No sets in this period</div>`, null, "strength");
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
      <label class="f"><span>Protein g per kg</span><input inputmode="decimal" value="${g.protein}" data-ch="goal" data-k="protein"></label></div>
      ${g.phase !== "maintain" ? `<div class="tiny muted" style="margin-top:6px">${f2(((Math.min(g.rate, ph.max) / 100) * c.kg))} kg/week ≈ ${f0(((Math.min(g.rate, ph.max) / 100) * c.kg * C.KCAL_PER_KG) / 7)} kcal/day. Max ${ph.max}%: faster ${g.phase === "cut" ? "loss costs muscle" : "gain is mostly fat"}.</div>` : ""}
      <div class="card" style="margin-top:12px"><div class="kv"><span>Maintenance</span><span>${f0(c.maintenance)} kcal · ${c.measured ? "measured" : "estimated"}</span></div>
      <div class="kv total"><span>Daily goal</span><span>${f0(c.target)} kcal · ${f0(c.protein)} g protein</span></div></div>`;

    h += `<h2>Theme</h2><div class="themes">${Object.entries(THEMES).map(([k, t]) => `<button class="theme ${S.theme === k ? "on" : ""}" data-a="setTheme" data-v="${k}" style="background:${t.bg};color:${t.text};border-color:${t.line}"><div class="sw">${["accent", "good", "warn", "bad", "p"].map((x) => `<i style="background:${t[x]}"></i>`).join("")}</div><span>${t.name}</span></button>`).join("")}</div>`;

    h += `<h2>Backup</h2><div class="card small"><div>Your data is stored only on this phone. Save a backup file now and then (to Files, iCloud Drive or AirDrop to your Mac). Deleting the app from the home screen deletes the data.</div>
      <div class="muted" style="margin-top:6px">Last backup: ${S.lastBackup ? dateLabel(S.lastBackup) : "never"}</div></div>
      <div class="btns"><button class="btn primary" data-a="backup">Save backup</button><button class="btn" data-a="restorePick">Restore</button></div>
      <input type="file" id="restore-file" accept="application/json,.json" style="display:none" data-ch="restore">`;
    h += `<h2>Danger</h2><button class="btn danger" data-a="wipe">Delete all data</button>
      <div class="tiny muted" style="margin:14px 0">thor · ${plural(S.foods.length, "food")} · ${(S.log.length === 1 ? "1 log entry" : `${S.log.length} log entries`)} · ${plural(S.sessions.length, "workout")} · ${plural(S.weights.length, "weigh-in")}</div>`;
    return h;
  },
};

function foodSub(f) {
  return [`per ${C.UNITS[f.unit].label}`, f.abv > 0 ? `${f1(f.abv)}% alcohol` : `P ${f1(f.protein)} · C ${f1(f.carbs)} · F ${f1(f.fat)}`].join(" · ");
}
function foodRows(foods, action) {
  if (!foods.length) return `<button class="empty" style="width:100%" data-a="newFood">No match. Tap to create it.</button>`;
  return foods.slice(0, 80).map((f) => `<button class="item" data-a="${action}" data-id="${f.id}"><div class="grow"><div class="t ellipsis">${esc(f.name)}</div><div class="s ellipsis">${foodSub(f)}</div></div><div class="k">${f0(f.kcal)}</div></button>`).join("");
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
    h += `<div class="exhead"><span class="t">${esc(e.name)}</span><span class="tiny muted">${C.KINDS[e.kind].hint}</span><button class="x muted" style="padding:4px 6px" data-a="wRemoveEx" data-i="${i}">✕</button></div>`;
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

// --- log food: pick → amount
let pick = { q: "", drinks: false };
function pickSheet() {
  return `<h3>Add food</h3><div class="inline" style="margin-top:10px"><input id="pf-q" placeholder="Search your foods" value="${esc(pick.q)}" data-in="pickSearch" autocomplete="off"><button class="btn" data-a="newFood" data-log="1">+ New</button></div>
    <div class="chips"><button class="chip ${pick.drinks ? "" : "on"}" data-a="pickDrinks" data-v="0">All</button><button class="chip ${pick.drinks ? "on" : ""}" data-a="pickDrinks" data-v="1">Drinks</button></div>
    <div class="list fill" id="pf-list">${pickList()}</div>`;
}
pickSheet.tall = true;
function pickList() {
  const q = pick.q.trim().toLowerCase();
  const recent = once("recent", () => {
    const r = {};
    for (const e of S.log) if (e.foodId && (r[e.foodId] || "") < e.date + e.time) r[e.foodId] = e.date + e.time;
    return r;
  });
  const foods = S.foods
    .filter((f) => (!pick.drinks || f.abv > 0) && (!q || q.split(/\s+/).every((w) => f.name.toLowerCase().includes(w))))
    .sort((a, b) => (recent[b.id] || "").localeCompare(recent[a.id] || "") || a.name.localeCompare(b.name));
  return foodRows(foods, "pickFood");
}

let entry = null; // { id?, date, time, food, amount }
const amountChips = (f) => (f.unit === "pc" ? [1, 2, 3, 4] : f.unit === "g" ? [50, 100, 150, 200, 300] : f.abv > 20 ? [40, 80, 120, 200] : f.abv >= 8 ? [150, 250, 375, 750] : f.abv > 0 ? [330, 500, 1000] : [100, 200, 250, 500]);
const defaultAmount = (f) => (f.unit === "pc" ? 1 : f.unit === "g" ? 100 : f.abv > 20 ? 40 : f.abv >= 8 ? 150 : f.abv > 0 ? 500 : 250);

function amountSheet() {
  const f = entry.food;
  const u = C.UNITS[f.unit];
  return `<h3>${esc(f.name)}</h3><div class="small muted">${f0(f.kcal)} kcal per ${u.label}${f.abv > 0 ? ` · ${f1(f.abv)}% alcohol` : ""}</div>
    <label class="f"><span>Amount (${f.unit === "pc" ? "pieces" : u.short})</span><input id="en-amt" inputmode="decimal" value="${entry.amount}" data-in="amountCalc" autofocus></label>
    <div class="chips">${amountChips(f).map((n) => `<button class="chip" data-a="setAmount" data-n="${n}">${n} ${f.unit === "pc" ? (n === 1 ? "pc" : "pcs") : u.short}</button>`).join("")}</div>
    <div id="en-calc">${amountCalc()}</div>
    <label class="f"><span>Time</span><input id="en-time" type="time" value="${entry.time}"></label>
    <button class="btn primary" data-a="saveEntry">${entry.id ? "Save" : "Add"}</button>
    ${entry.id ? `<button class="btn danger" data-a="deleteEntry">Delete</button>` : ""}`;
}
function amountCalc() {
  const p = C.portion(entry.food, num($("en-amt")?.value ?? entry.amount));
  return `<div class="kv total"><span><b style="font-size:22px;color:var(--text)">${f0(p.kcal)}</b> kcal</span><span class="small muted">${p.alcohol > 0 ? `${f0(p.alcohol)} g alcohol · ${f1(p.alcohol / C.STD_DRINK_G)} drinks` : `P ${f1(p.protein)} · C ${f1(p.carbs)} · F ${f1(p.fat)}`}</span></div>`;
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
  nav: (d) => {
    view = d.v;
    closeSheet();
    changed();
    window.scrollTo(0, 0);
  },
  prevDay: () => {
    date = C.addDays(date, -1);
    changed();
  },
  nextDay: () => {
    if (date < C.localISO()) date = C.addDays(date, 1);
    changed();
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
  togglePartial: () => {
    if (S.partial[date]) delete S.partial[date];
    else S.partial[date] = true;
    changed();
    toast(S.partial[date] ? "Partial day: left out of the maintenance math" : "Full day: counts for the maintenance math", 3200);
  },

  // food log
  addFood: () => {
    pick = { q: "", drinks: false };
    sheet(pickSheet);
  },
  pickDrinks: (d) => {
    pick.drinks = d.v === "1";
    drawSheet(false);
  },
  pickFood: (d) => {
    const f = foodById()[d.id];
    entry = { date, time: hm(), food: f, amount: defaultAmount(f) };
    sheet(amountSheet);
  },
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
  editEntry: (d) => {
    const e = S.log.find((x) => x.id === d.id);
    const per = C.UNITS[e.unit]?.per ?? 100;
    const k = e.amount ? per / e.amount : 0;
    const f = foodById()[e.foodId] || { id: e.foodId, name: e.name, unit: e.unit, kcal: e.kcal * k, protein: e.protein * k, carbs: e.carbs * k, fat: e.fat * k, abv: 0 };
    entry = { id: e.id, date: e.date, time: e.time, food: f, amount: e.amount, alcoholPer: e.amount ? (e.alcohol || 0) / e.amount : 0 };
    sheet(amountSheet);
  },
  saveEntry: () => {
    const amount = num(val("en-amt"));
    if (!amount) return toast("Enter an amount");
    const f = entry.food;
    const p = C.portion(f, amount);
    if (!foodById()[f.id] && entry.alcoholPer) p.alcohol = entry.alcoholPer * amount;
    const row = { id: entry.id || uid(), date: entry.date, time: val("en-time") || hm(), foodId: f.id, name: f.name, unit: f.unit, amount, ...p };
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

  // food library
  newFood: (d) => {
    ff = { name: (stack.length ? pick.q : foodQuery).trim(), unit: "g", kcal: "", protein: "", carbs: "", fat: "", abv: "", thenLog: d.log === "1" };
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
    if (ff.thenLog) {
      entry = { date, time: hm(), food, amount: defaultAmount(food) };
      stack = [];
      sheet(amountSheet);
      render();
    } else {
      closeSheet();
      changed();
    }
    toast(`Saved ${name}`);
  },
  deleteFood: () => {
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

  newExercise: (d) => {
    xf = { name: exPick.q && d.pick ? exPick.q.trim() : "", kind: "weights", met: "", thenPick: d.pick === "1" };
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
    S.goal.phase = d.v;
    S.goal.rate = C.PHASES[d.v].rate;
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
    const q = foodQuery.trim().toLowerCase();
    $("food-list").innerHTML = foodRows(S.foods.filter((f) => !q || q.split(/\s+/).every((w) => f.name.toLowerCase().includes(w))).sort((a, b) => a.name.localeCompare(b.name)), "editFood");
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
    S.goal[el.dataset.k] = num(el.value);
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

await load();
applyTheme(S.theme);
render();
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
