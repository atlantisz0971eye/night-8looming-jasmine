// The supervisor: every so often a language model is shown a SUMMARY of how her learning has been going and says what it
// sees and which dials it would turn. Pure functions here (no network): what it may touch, what it is shown, how its
// answer is read, and what is let through. The daemon makes the call (scripts/mind_daemon.mjs).
//
// Three modes: off; report (it is asked, its answer is logged with what it would have changed, nothing changes); apply (the
// changes that pass the checks below are made, each one logged with its reason). Whatever it says, only these dials can move,
// only inside their range, by at most 20% of the current value, and at most three at a time. It is never shown raw memories,
// names or positions, and it cannot touch the energy economy: the number she is judged on is not a dial it may turn.

import { MIND_PARAMS } from './learn.js';

// dial: [min, max, what it does]
export const DIALS = {
  tau0: [150, 2000, 'forgetting time constant, in windows: larger = she keeps things longer'],
  reinfGain: [0.2, 2, 'how much repeated, spaced meetings slow forgetting'],
  pruneBelow: [0.01, 0.12, 'strength below which a concept is forgotten for good: larger = more forgetting'],
  recallTemp: [0.05, 0.5, 'softmax temperature of attention recall: lower = always the same few, higher = more spread out'],
  recallGain: [0.05, 0.5, 'how much a recall strengthens a concept'],
  habit: [0.05, 1, 'habituation: how much a thing met again and again teaches less'],
  gainS: [0.1, 0.6, 'how much one meeting strengthens a concept'],
  reconsolidate: [0.005, 0.06, 'how far a recalled memory drifts towards the present'],
};
export const MAX_STEP = 0.2, MAX_CHANGES = 3;

const r3 = (x) => Math.round(x * 1000) / 1000;
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

// What the model is shown for one stretch of rows: numbers only.
export function summarize(rows, from, to) {
  const rs = rows.slice(from, to); if (!rs.length) return null;
  const col = (k) => rs.map((r) => Number(r[k]) || 0);
  const first = rs[0], last = rs[rs.length - 1], energy = col('energy');
  return {
    windows: rs.length, simulated_minutes: Math.round(((last.t - first.t) + 10) / 60),
    energy: { mean: r3(mean(energy)), min: r3(Math.min(...energy)), max: r3(Math.max(...energy)), start: r3(energy[0]), end: r3(energy[energy.length - 1]) },
    share_of_time_hungry: r3(mean(col('hunger').map((h) => (h > 0.5 ? 1 : 0)))),
    facts_known: { start: first.known, end: last.known }, facts_gained_in_stretch: last.known - first.known,
    concepts: { min: Math.min(...col('nodes')), max: Math.max(...col('nodes')), end: last.nodes },
    mean_strength: { mean: r3(mean(col('strength'))), end: last.strength },
    forgotten_in_stretch: col('forgot').reduce((s, x) => s + x, 0), recalls_in_stretch: last.recalls - first.recalls,
    rumination: { mean: r3(mean(col('rumination'))), end: last.rumination },
    valence_P: { mean: r3(mean(col('P'))), mood_end: last.mood_P }, arousal_A_mean: r3(mean(col('A'))), dominance_D_mean: r3(mean(col('D'))),
    surprise_mean: r3(mean(col('surprise'))), learning_progress_mean: r3(mean(col('progress'))),
    km_from_start_end: r3((last.dist_home_m || 0) / 1000), health_fixes_in_stretch: (last.health_fixes || 0) - (first.health_fixes || 0),
  };
}

export function dialsNow(params) { return Object.fromEntries(Object.keys(DIALS).map((k) => [k, params[k]])); }

export const SYSTEM = `You are the supervisor of a small learning system called Yasmine's mind, inside a research project about whether a machine can form a symbiotic relationship with people. The system walks a simulated route through London and is told real Wikipedia facts. It builds concepts (a growing neural gas), forgets them as time passes, recalls them by attention, and dreams. Its energy rises when it learns facts and falls as it lives and recalls; hunger is low energy.
You are shown numbers only, for the latest stretch and the one before it. Judge how the learning is going: is it starving, forgetting too fast or too little, stuck recalling the same few things (rumination near 1), flat, or healthy? A numeric fault such as non-finite values is a bug for people to fix, not something to tune around: say so.
You may propose changes to these dials only (current value, allowed range, meaning are given). Propose at most ${MAX_CHANGES}, each at most ${MAX_STEP * 100}% from the current value; propose nothing if things look fine. You cannot change the energy economy or anything else.
Answer in JSON only: {"diagnosis": "2 to 4 plain sentences", "concerns": ["short items"], "proposals": [{"dial": "name", "value": number, "reason": "one sentence"}]}`;

export function promptFor({ n, minutes, latest, previous, params }) {
  const dials = Object.entries(DIALS).map(([k, [, , what]]) => { const [lo, hi] = limits(k); return { dial: k, current: params[k], min: lo, max: hi, meaning: what }; });
  return JSON.stringify({ at_window: n, simulated_minutes_so_far: minutes, latest_stretch: latest, previous_stretch: previous, dials }, null, 1);
}

// Reads the model's answer. Never throws: a reply that cannot be read gives { ok: false }.
export function parseAdvice(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return { ok: false, error: 'no json in the reply' };
  let j; try { j = JSON.parse(s.slice(a, b + 1)); } catch (e) { return { ok: false, error: 'json did not parse' }; }
  const clean = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  return {
    ok: true, diagnosis: clean(j.diagnosis, 900), concerns: (Array.isArray(j.concerns) ? j.concerns : []).slice(0, 6).map((c) => clean(c, 160)),
    proposals: (Array.isArray(j.proposals) ? j.proposals : []).slice(0, 12).map((p) => ({ dial: clean(p && p.dial, 40), value: Number(p && p.value), reason: clean(p && p.reason, 240) })),
  };
}

// What is allowed to pass: known dials only, finite numbers, inside the range, within 20% of now, three at most (in the order given).
// Returns [{ dial, from, to, asked, reason, clamped }]; a proposal that changes nothing is left out.
// A dial may only wander within a factor BAND of where it started (its default), so that twenty per cent at a time cannot add up to
// a dial pinned at the end of its range, which is what happened in the first overnight run.
export const BAND = 2;
export function limits(dial) { const [lo, hi] = DIALS[dial], base = MIND_PARAMS[dial]; return [Math.max(lo, base / BAND), Math.min(hi, base * BAND)]; }

export function vet(proposals, params) {
  const out = [], seen = new Set();
  for (const p of proposals || []) {
    if (out.length >= MAX_CHANGES) break;
    const d = DIALS[p.dial]; if (!d || seen.has(p.dial) || !Number.isFinite(p.value)) continue;
    seen.add(p.dial);
    const [lo, hi] = limits(p.dial), cur = params[p.dial];
    const to = Math.min(hi, Math.max(lo, Math.min(cur * (1 + MAX_STEP), Math.max(cur * (1 - MAX_STEP), p.value))));
    const v = Math.round(to * 10000) / 10000;
    if (Math.abs(v - cur) < 1e-9) continue;
    out.push({ dial: p.dial, from: cur, to: v, asked: p.value, reason: p.reason, clamped: Math.abs(v - p.value) > 1e-9 });
  }
  return out;
}

// Makes the vetted changes (apply mode only). Returns them.
export function applyChanges(params, changes) { for (const c of changes) params[c.dial] = c.to; return changes; }
