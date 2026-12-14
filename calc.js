// All the body math. Pure functions (no screen, no storage) so they can be tested.

export const KCAL_PER_KG = 7700; // energy in 1 kg of body weight
export const REP_SEC = 3; // one bodyweight rep ≈ 3 s of work
export const WEIGHTS_SET_MIN = 2; // one set of weights incl. rest ≈ 2 min
export const STEP_KCAL_PER_KG = 0.0005; // walking ≈ 0.5 kcal per kg per 1000 steps
export const ETHANOL_G_PER_ML = 0.789;
export const STD_DRINK_G = 10; // grams of pure alcohol in one standard drink
export const HEAVY_DAY_G = 60; // 6 standard drinks in a day counts as heavy
export const DEFAULT_KG = 75; // used until the first weigh-in

const sum = (a) => a.reduce((s, v) => s + v, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : 0);

// ------------------------------------------------------------------ dates ("YYYY-MM-DD")

export const dayNum = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
export const fromDayNum = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
export const addDays = (iso, n) => fromDayNum(dayNum(iso) + n);
export const localISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function daysBack(end, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(end, -i));
  return out;
}

// ------------------------------------------------------------------ energy out

/** Resting energy (Mifflin–St Jeor), kcal/day. */
export function bmr({ sex, age, height }, kg) {
  if (!kg || !age || !height) return 0;
  return 10 * kg + 6.25 * height - 5 * age + (sex === "f" ? -161 : 5);
}

export const stepsKcal = (steps, kg) => (steps || 0) * STEP_KCAL_PER_KG * kg;

// ------------------------------------------------------------------ food

/** A food's values are per 100 g, per 100 ml or per 1 piece. */
export const UNITS = {
  g: { per: 100, label: "100 g", short: "g" },
  ml: { per: 100, label: "100 ml", short: "ml" },
  pc: { per: 1, label: "1 piece", short: "pcs" },
};

export const alcoholG = (ml, abv) => (ml * abv) / 100 * ETHANOL_G_PER_ML;

/** kcal per 100 ml of a drink: alcohol has 7 kcal/g, carbs and protein 4. */
export const drinkKcal100 = (abv, carbs = 0, protein = 0) => abv * ETHANOL_G_PER_ML * 7 + 4 * (carbs + protein);

/** Nutrients for `amount` (g, ml or pieces) of a food. */
export function portion(food, amount) {
  const f = amount / (UNITS[food.unit]?.per ?? 100);
  return {
    kcal: (food.kcal || 0) * f,
    protein: (food.protein || 0) * f,
    carbs: (food.carbs || 0) * f,
    fat: (food.fat || 0) * f,
    // `alc`: grams of alcohol per unit, for meals and entries whose food is gone
    alcohol: food.alc != null ? food.alc * f : food.unit === "ml" && food.abv > 0 ? alcoholG(amount, food.abv) : 0,
  };
}

// ------------------------------------------------------------------ training

export const KINDS = {
  weights: { label: "Weights", hint: "reps × kg" },
  bodyweight: { label: "Bodyweight", hint: "reps, your body weight counts" },
  time: { label: "Cardio / time", hint: "minutes" },
};
export const DEFAULT_MET = { weights: 5, bodyweight: 8, time: 7 };

/**
 * kcal burned by one set, on top of resting (MET − 1, so it's not counted
 * twice with the resting burn):
 * - time: MET × body kg × hours
 * - bodyweight: MET × (body kg + extra kg) × reps × 3 s, so push-ups cost
 *   more when you're heavier or wear a vest
 * - weights: MET × body kg × 2 min per set (lifting + rest)
 */
export function setKcal(kind, met, set, kg) {
  const net = Math.max(0, (met || DEFAULT_MET[kind] || 5) - 1);
  if (kind === "time") return (net * kg * (+set.min || 0)) / 60;
  if (kind === "bodyweight") return (net * (kg + (+set.kg || 0)) * (+set.reps || 0) * REP_SEC) / 3600;
  return +set.reps > 0 ? (net * kg * WEIGHTS_SET_MIN) / 60 : 0;
}

export function sessionKcal(session, exById, kg) {
  let k = 0;
  for (const it of session.items || []) {
    const ex = exById[it.exId];
    if (!ex) continue;
    for (const s of it.sets) k += setKcal(ex.kind, ex.met, s, kg);
  }
  return k;
}

/** Estimated 1-rep max (Epley). */
export const epley = (kg, reps) => (kg > 0 && reps > 0 ? (reps === 1 ? kg : kg * (1 + reps / 30)) : 0);

/** The number a set is ranked by: est. 1RM for weights, reps (plus extra kg) for bodyweight, minutes for time. */
export function setScore(kind, s) {
  if (kind === "weights") return epley(+s.kg || 0, +s.reps || 0);
  if (kind === "bodyweight") return +s.kg > 0 ? epley(+s.kg, +s.reps || 0) * 100 + (+s.reps || 0) : +s.reps || 0;
  return +s.min || 0;
}

export function describeSet(kind, s) {
  if (kind === "weights") return `${fmt(+s.kg || 0)} kg × ${+s.reps || 0}`;
  if (kind === "bodyweight") return `${+s.reps || 0} reps${+s.kg > 0 ? ` +${fmt(+s.kg)} kg` : ""}`;
  return `${fmt(+s.min || 0)} min`;
}
const fmt = (v) => String(Math.round(v * 10) / 10);

/** Best set of an exercise across sessions, plus the best set of each session (for the progress chart). */
export function records(sessions, exId, kind) {
  let best = null;
  const history = [];
  for (const ses of [...sessions].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    let top = null;
    for (const it of ses.items || []) {
      if (it.exId !== exId) continue;
      for (const s of it.sets) {
        const v = setScore(kind, s);
        if (v > 0 && (!top || v > top.value)) top = { value: v, set: s, date: ses.date };
      }
    }
    if (!top) continue;
    history.push(top);
    if (!best || top.value > best.value) best = top;
  }
  return { best, history };
}

/** Records broken by `session` compared with every other session. */
export function newRecords(session, sessions, exById) {
  const others = sessions.filter((s) => s.id !== session.id);
  const out = [];
  for (const it of session.items || []) {
    const ex = exById[it.exId];
    if (!ex) continue;
    const prev = records(others, ex.id, ex.kind).best;
    const mine = records([session], ex.id, ex.kind).best;
    if (mine && prev && mine.value > prev.value + 1e-9) out.push(`${ex.name}: ${describeSet(ex.kind, mine.set)}`);
  }
  return out;
}

// ------------------------------------------------------------------ weight and maintenance

/** Smoothed weight (exponential moving average) so water swings don't hide the trend. */
export const TREND_HALF_LIFE = 7; // days: a weigh-in counts half as much a week later
const TREND_WINDOW = 28; // days of weigh-ins used for each point

/**
 * Trend weight on each weigh-in day. Recent weigh-ins count more (half as much after a week).
 * Few weigh-ins: a weighted average, so the line runs between the dots.
 * 4+ weigh-ins over 7+ days: a weighted straight-line fit, so the trend doesn't lag behind while you lose.
 * It never leaves the range of the weigh-ins it is built from.
 */
export function weightTrend(weightsAsc) {
  return weightsAsc.map((w, i) => {
    const d = dayNum(w.date);
    const pts = [];
    for (let j = i; j >= 0; j--) {
      const age = d - dayNum(weightsAsc[j].date);
      if (age > TREND_WINDOW) break;
      pts.push({ x: -age, y: weightsAsc[j].kg, w: 0.5 ** (age / TREND_HALF_LIFE) });
    }
    const W = pts.reduce((s, p) => s + p.w, 0);
    const mx = pts.reduce((s, p) => s + p.w * p.x, 0) / W;
    const my = pts.reduce((s, p) => s + p.w * p.y, 0) / W;
    let trend = my;
    const span = -Math.min(...pts.map((p) => p.x));
    if (pts.length >= 4 && span >= 7) {
      let num = 0, den = 0;
      for (const p of pts) {
        num += p.w * (p.x - mx) * (p.y - my);
        den += p.w * (p.x - mx) ** 2;
      }
      if (den) trend = my + (num / den) * (0 - mx); // the fitted line at today (x = 0)
    }
    const ys = pts.map((p) => p.y);
    trend = Math.min(Math.max(trend, Math.min(...ys)), Math.max(...ys));
    return { date: w.date, kg: w.kg, trend };
  });
}

/** Least-squares slope of [x, y] points. */
export function slope(points) {
  const n = points.length;
  if (n < 2) return 0;
  const mx = mean(points.map((p) => p[0]));
  const my = mean(points.map((p) => p[1]));
  let num = 0, den = 0;
  for (const [x, y] of points) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  return den ? num / den : 0;
}

/** Rules for learning your real burn. Early weeks of a diet lose water and stored carbs, not fat. */
export const LEARN = { days: 14, span: 21, full: 35, maxKcal: 400 };

/**
 * Real maintenance from your own data: what you ate on fully logged days,
 * corrected by how fast your smoothed weight moved (1 kg ≈ 7700 kcal).
 * Needs 14+ fully logged days and 4+ weigh-ins spread over 21+ days.
 */
export function measuredMaintenance(days, weightsAsc) {
  const done = days.filter((d) => d.complete);
  if (done.length < LEARN.days || weightsAsc.length < 4) return null;
  const span = dayNum(weightsAsc.at(-1).date) - dayNum(weightsAsc[0].date);
  if (span < LEARN.span) return null;
  // smoothed weight, from the first week on (before that it has too few weigh-ins to settle)
  const start = dayNum(weightsAsc[0].date) + 7;
  const perDay = slope(weightTrend(weightsAsc).filter((w) => dayNum(w.date) >= start).map((w) => [dayNum(w.date), w.trend]));
  return { kcal: mean(done.map((d) => d.kcal)) - perDay * KCAL_PER_KG, days: done.length, weighIns: weightsAsc.length, span, kgPerWeek: perDay * 7 };
}

/**
 * How much to correct the formula burn by. It phases in (a quarter at 3 weeks of weigh-ins,
 * all of it at 5) and never moves the burn more than ±400 kcal a day.
 */
export function burnCorrection(measured, formulaBurn) {
  if (!measured) return 0;
  const share = Math.min(1, 0.25 + (0.75 * (measured.span - LEARN.span)) / (LEARN.full - LEARN.span));
  return Math.min(LEARN.maxKcal, Math.max(-LEARN.maxKcal, (measured.kcal - formulaBurn) * share));
}

export const PHASES = {
  cut: { label: "Lose", rate: 0.5, max: 1 },
  maintain: { label: "Maintain", rate: 0, max: 0 },
  bulk: { label: "Gain", rate: 0.25, max: 0.5 },
};

/** Daily kcal target: maintenance ± rate (% of body weight per week). */
export function targetKcal(maintenance, kg, phase, ratePct, sex) {
  const sign = phase === "cut" ? -1 : phase === "bulk" ? 1 : 0;
  const rate = Math.min(Math.max(0, ratePct || 0), PHASES[phase]?.max ?? 0);
  const t = maintenance + (sign * (rate / 100) * kg * KCAL_PER_KG) / 7;
  return Math.round(Math.max(sex === "f" ? 1200 : 1500, t) / 10) * 10;
}

/**
 * Progress toward a target weight. Weights are smoothed (trend) values.
 * planPct: the goal rate in % of body weight per week. paceKgWeek: how fast you really moved lately (null if unknown).
 * Returns pct done (0–100), kg left, and weeks left at the plan and at your real pace (null when it never gets there).
 */
export function goalProgress({ phase, startKg, targetKg, nowKg, planPct, paceKgWeek }) {
  const dir = phase === "cut" ? -1 : 1;
  const total = (targetKg - startKg) * dir;
  const left = Math.max(0, (targetKg - nowKg) * dir);
  const pct = total > 0 ? Math.min(100, Math.max(0, ((total - left) / total) * 100)) : left === 0 ? 100 : 0;
  const r = Math.min(Math.max(0, planPct || 0), PHASES[phase]?.max ?? 0) / 100;
  // the plan is a % of your weight each week, so the kg per week shrink (cut) or grow (bulk) as you go
  const weeksPlan = left === 0 ? 0 : r > 0 ? Math.log(targetKg / nowKg) / Math.log(1 + dir * r) : null;
  const toward = paceKgWeek != null ? paceKgWeek * dir : 0;
  const weeksPace = left === 0 ? 0 : toward > 0.01 ? left / toward : null;
  return { pct, left, done: left === 0, weeksPlan, weeksPace };
}

/**
 * Grams to aim for in a day: protein from body weight, fat as a share of the day's kcal goal,
 * and carbs fill the rest of the goal (4 kcal/g protein and carbs, 9 kcal/g fat).
 */
export function macroTargets(kcal, proteinG, fatPct = 25) {
  const fat = (kcal * Math.min(Math.max(fatPct, 0), 100)) / 100 / 9;
  const carbs = Math.max(0, (kcal - proteinG * 4 - fat * 9) / 4);
  return { protein: proteinG, fat, carbs };
}

// ------------------------------------------------------------------ steps pasted from Health

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Lines like "2026-12-02 8432", "26/11/2026, 12:00 6186" or "26 Nov 2026 at 00:00 6,186"
 * → [["2026-11-26", 6186], ...]. dd/mm vs mm/dd is guessed from the whole text.
 */
export function parseSteps(text) {
  let t = String(text || "").trim();
  try {
    const j = JSON.parse(t);
    if (typeof j === "string") t = j;
    else if (j && typeof j === "object") t = Array.isArray(j.lines || j) ? (j.lines || j).join("\n") : String(j.lines ?? "");
  } catch {}
  const lines = t.replace(/\\n/g, "\n").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const slash = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/;
  let dayFirst = true;
  for (const l of lines) {
    const m = l.match(slash);
    if (!m) continue;
    if (+m[2] > 12) { dayFirst = false; break; }
    if (+m[1] > 12) { dayFirst = true; break; }
  }
  const out = new Map();
  for (const l of lines) {
    let iso = null, rest = l;
    let m;
    if ((m = l.match(/(\d{4})-(\d{2})-(\d{2})/))) iso = `${m[1]}-${m[2]}-${m[3]}`;
    else if ((m = l.match(slash))) {
      const [a, b] = dayFirst ? [+m[1], +m[2]] : [+m[2], +m[1]];
      const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
      iso = `${y}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`;
    } else if ((m = l.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})/))) {
      const mo = MONTHS.indexOf(m[2].toLowerCase()) + 1;
      if (mo) iso = `${m[3]}-${String(mo).padStart(2, "0")}-${String(+m[1]).padStart(2, "0")}`;
    } else if ((m = l.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/))) {
      const mo = MONTHS.indexOf(m[1].toLowerCase()) + 1;
      if (mo) iso = `${m[3]}-${String(mo).padStart(2, "0")}-${String(+m[2]).padStart(2, "0")}`;
    }
    if (!iso || !m) continue;
    rest = l.replace(m[0], " ").replace(/\d{1,2}:\d{2}(:\d{2})?\s*([AaPp][Mm])?/g, " ");
    const nums = rest.match(/\d[\d,  ]*(\.\d+)?/g);
    if (!nums) continue;
    const steps = Math.round(parseFloat(nums.at(-1).replace(/[,  ]/g, "")));
    if (!isFinite(steps) || isNaN(dayNum(iso))) continue;
    out.set(iso, (out.get(iso) || 0) + steps);
  }
  return [...out.entries()].sort();
}
