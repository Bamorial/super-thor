// Everything lives on this device: one state object saved to IndexedDB
// (with a copy in localStorage as a second safety net).
import { FOODS, EXERCISES } from "./seed.js";
import { localISO } from "./calc.js";

const DB = "better-thor";
const STORE = "kv";
const KEY = "state";
export const VERSION = 1;

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

function fresh() {
  return {
    v: VERSION,
    profile: { sex: "m", age: 30, height: 178, activity: 1.2 },
    goal: { phase: "maintain", rate: 0, protein: 1.8 },
    theme: "dark-plus",
    foods: [], // { id, name, unit: g|ml|pc, kcal, protein, carbs, fat, abv }
    log: [], // { id, date, time, foodId, name, unit, amount, kcal, protein, carbs, fat, alcohol }
    meals: [], // { id, name, items: [{ foodId, amount }], portions, cookedG }
    exercises: [], // { id, name, kind: weights|bodyweight|time, met }
    templates: [], // { id, name, items: [{ exId, sets, reps, kg, min }] }
    sessions: [], // { id, date, name, items: [{ exId, sets: [{ reps, kg, min }] }] }
    weights: [], // { id, date, kg }
    steps: {}, // date → steps
    partial: {}, // date → true when that day's food log is not complete
    active: null, // workout in progress
    lastBackup: null,
    created: localISO(),
  };
}

export const S = {};

let dbp = null;
function idb() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function idbGet() {
  const db = await idb();
  return new Promise((res, rej) => {
    const q = db.transaction(STORE).objectStore(STORE).get(KEY);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
async function idbPut(v) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(v, KEY);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

function seed(s) {
  s.foods = FOODS.map((f) => ({ id: uid(), ...f }));
  s.exercises = EXERCISES.map((e) => ({ id: uid(), ...e }));
}

export async function load() {
  let data = null;
  try {
    data = await idbGet();
  } catch {}
  if (!data) {
    try {
      data = JSON.parse(localStorage.getItem(DB) || "null");
    } catch {}
  }
  replace(data);
  if (!data) {
    seed(S);
    flush();
  }
  navigator.storage?.persist?.().catch(() => {});
}

function replace(data) {
  for (const k of Object.keys(S)) delete S[k];
  const base = fresh();
  Object.assign(S, base, data || {});
  S.profile = { ...base.profile, ...(data?.profile || {}) };
  S.goal = { ...base.goal, ...(data?.goal || {}) };
}

let timer = null;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 120);
}
export function flush() {
  clearTimeout(timer);
  const snapshot = JSON.parse(JSON.stringify(S));
  idbPut(snapshot).catch(() => {});
  try {
    localStorage.setItem(DB, JSON.stringify(snapshot));
  } catch {}
}

// ------------------------------------------------------------------ backup

export function backupJSON() {
  const { active, ...data } = S;
  return JSON.stringify({ app: "better-thor", version: VERSION, exported: new Date().toISOString(), data }, null, 1);
}

/** Replace everything with a backup file's contents. Throws on a file that isn't a backup. */
export function restore(text) {
  const j = JSON.parse(text);
  const data = j && j.app === "better-thor" ? j.data : null;
  if (!data || !Array.isArray(data.foods) || !Array.isArray(data.log)) throw new Error("This is not a thor backup file");
  replace({ ...data, active: null });
  flush();
}

export function resetAll() {
  replace(null);
  seed(S);
  flush();
}
