import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../calc.js";

const near = (a, b, eps = 0.5) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test("food portions per 100 g, 100 ml and piece", () => {
  const egg = { unit: "pc", kcal: 72, protein: 6.3, carbs: 0.4, fat: 4.8 };
  near(C.portion(egg, 3).kcal, 216);
  near(C.portion(egg, 3).protein, 18.9, 0.01);
  const rice = { unit: "g", kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 };
  near(C.portion(rice, 250).kcal, 325);
  const beer = { unit: "ml", kcal: C.drinkKcal100(5, 3.6), abv: 5 };
  near(C.portion(beer, 500).alcohol, 19.7, 0.1); // ~2 standard drinks
  near(C.portion(beer, 500).kcal, 210, 5);
});

test("training kcal uses body weight", () => {
  const push = (kg) => C.setKcal("bodyweight", 8, { reps: 30 }, kg);
  near(push(80), 14, 0.5); // 7 × 80 × 90 s / 3600
  assert.ok(push(100) > push(80));
  assert.ok(C.setKcal("bodyweight", 8, { reps: 30, kg: 10 }, 80) > push(80)); // weighted vest
  near(C.setKcal("time", 9.8, { min: 30 }, 80), 352, 1);
  near(C.setKcal("weights", 5, { reps: 8, kg: 100 }, 80), 10.7, 0.1);
  assert.equal(C.setKcal("weights", 5, { reps: 0, kg: 100 }, 80), 0);
});

test("records and 1RM", () => {
  near(C.epley(100, 5), 116.7, 0.1);
  assert.equal(C.epley(100, 1), 100);
  const ex = { b: { id: "b", name: "Bench", kind: "weights" } };
  const s1 = { id: "1", date: "2026-11-01", items: [{ exId: "b", sets: [{ reps: 5, kg: 80 }] }] };
  const s2 = { id: "2", date: "2026-11-08", items: [{ exId: "b", sets: [{ reps: 5, kg: 85 }, { reps: 3, kg: 70 }] }] };
  const r = C.records([s1, s2], "b", "weights");
  assert.equal(r.best.set.kg, 85);
  assert.equal(r.history.length, 2);
  assert.deepEqual(C.newRecords(s2, [s1, s2], ex), ["Bench: 85 kg × 5"]);
  assert.deepEqual(C.newRecords(s1, [s1, s2], ex), []);
});

test("maintenance and target", () => {
  const days = [];
  const weights = [];
  for (let i = 0; i < 22; i++) {
    const d = C.addDays("2026-11-01", i);
    days.push({ date: d, kcal: 2200, complete: true });
    weights.push({ date: d, kg: 80 - (0.5 / 7) * i }); // losing 0.5 kg/week
  }
  const m = C.measuredMaintenance(days, weights);
  near(m.kcal, 2200 + (0.5 / 7) * 7700, 1); // 2750
  near(m.kgPerWeek, -0.5, 0.001);
  assert.equal(C.measuredMaintenance(days.slice(0, 5), weights), null);
  assert.equal(C.measuredMaintenance(days, weights.slice(0, 15)), null); // weigh-ins over < 21 days
  near(C.burnCorrection(m, 2550), 50, 1); // 200 off, a quarter at 3 weeks
  assert.equal(C.burnCorrection({ ...m, span: 40 }, 1000), 400); // capped
  assert.equal(C.burnCorrection(null, 2000), 0);
  assert.equal(C.targetKcal(2750, 80, "cut", 0.5, "m"), 2310);
  assert.equal(C.targetKcal(2750, 80, "cut", 5, "m"), 1870); // capped at 1 %/week
  assert.equal(C.targetKcal(1600, 60, "cut", 1, "f"), 1200); // floor
  assert.equal(C.targetKcal(2500, 80, "maintain", 0.5, "m"), 2500);
  near(C.bmr({ sex: "m", age: 30, height: 180 }, 80), 1780);
});

test("weight trend smooths", () => {
  // few weigh-ins: weighted average, between the dots
  const t = C.weightTrend([{ date: "2026-12-03", kg: 103 }, { date: "2026-12-04", kg: 102.9 }, { date: "2026-12-05", kg: 102.3 }]);
  assert.ok(t[2].trend < 102.9 && t[2].trend > 102.3, String(t[2].trend));
  // steady loss of 0.1 kg/day with noise: the trend sits on the line, no lag
  const w = Array.from({ length: 21 }, (_, i) => ({ date: C.addDays("2026-11-01", i), kg: 100 - 0.1 * i + (i % 2 ? 0.4 : -0.4) }));
  near(C.weightTrend(w).at(-1).trend, 98, 0.25);
});

test("steps pasted from the Health shortcut", () => {
  assert.deepEqual(C.parseSteps("2026-12-02 8432\n2026-12-03 1878"), [["2026-12-02", 8432], ["2026-12-03", 1878]]);
  assert.deepEqual(C.parseSteps("26/11/2026, 12:00 6186\n27/11/2026, 12:00 16343"), [["2026-11-26", 6186], ["2026-11-27", 16343]]);
  assert.deepEqual(C.parseSteps("11/26/2026 6,186"), [["2026-11-26", 6186]]);
  assert.deepEqual(C.parseSteps('{"lines":"03\\/12\\/2026, 12:00 1878"}'), [["2026-12-03", 1878]]);
  assert.deepEqual(C.parseSteps("26 Nov 2026 at 00:00 7001"), [["2026-11-26", 7001]]);
  assert.deepEqual(C.parseSteps("Dec 2, 2026 at 12:00 AM 9000"), [["2026-12-02", 9000]]);
  assert.deepEqual(C.parseSteps("hello"), []);
});

test("target weight progress and time left", () => {
  const g = C.goalProgress({ phase: "cut", startKg: 105, targetKg: 95, nowKg: 102.5, planPct: 0.5, paceKgWeek: -0.6 });
  near(g.pct, 25, 0.01);
  near(g.left, 7.5, 0.01);
  near(g.weeksPlan, 15.1, 0.2); // 0.5 %/week of a shrinking weight
  near(g.weeksPace, 12.5, 0.01);
  assert.equal(C.goalProgress({ phase: "cut", startKg: 105, targetKg: 95, nowKg: 102, planPct: 0.5, paceKgWeek: 0.2 }).weeksPace, null);
  assert.equal(C.goalProgress({ phase: "cut", startKg: 105, targetKg: 95, nowKg: 94.8, planPct: 0.5, paceKgWeek: -0.5 }).done, true);
  const b = C.goalProgress({ phase: "bulk", startKg: 70, targetKg: 75, nowKg: 71, planPct: 0.25, paceKgWeek: 0.2 });
  near(b.pct, 20, 0.01);
  near(b.weeksPace, 20, 0.01);
});

test("macro targets: protein from body weight, fat share, carbs fill the rest", () => {
  const m = C.macroTargets(2000, 150, 25);
  near(m.fat, 55.6, 0.1); // 500 kcal
  near(m.carbs, 225, 0.1); // 2000 − 600 − 500 = 900 kcal
  assert.equal(C.macroTargets(1000, 200, 30).carbs, 0); // never below zero
});

test("early water loss doesn't blow up the goal", () => {
  // real data: 103 -> 99.9 kg in 10 days on ~2,340 kcal (first weeks of a cut)
  const w = [["2026-12-03", 103], ["2026-12-04", 102.9], ["2026-12-05", 102.3], ["2026-12-09", 101.1], ["2026-12-10", 100.5], ["2026-12-11", 100.8], ["2026-12-13", 99.9]];
  const weights = w.map(([date, kg]) => ({ date, kg }));
  const days = C.daysBack("2026-12-13", 11).map((date) => ({ date, kcal: 2336, complete: true }));
  assert.equal(C.measuredMaintenance(days, weights), null);
  assert.equal(C.burnCorrection(C.measuredMaintenance(days, weights), 2770), 0);
});
