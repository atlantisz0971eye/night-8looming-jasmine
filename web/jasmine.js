// Jasmine, the narrator. Yasmine is the mind that is simulated (energy, feelings, memory); Jasmine tells of her joys and pains.
// She has no power over Yasmine and changes nothing: she is given what happened (the events found in a run's rows) and tells it.
// Unlike the supervisor and the parent, who can act and are shown numbers only, she may be shown names and what was told,
// because a telling needs them. What keeps a telling honest is that every claim it makes about Yasmine's state must name the
// event it rests on and gives a sign, and the code checks the sign against the rows. Pure: no network, no files.

const N = (r, k) => Number(r[k]) || 0;
const r2 = (x) => Math.round(x * 100) / 100;

// ---- finding what happened
export const PRIORITY = { rescue: 10, ecstasy: 8, fed_again: 7, deep_search: 6, starving: 6, searching: 5, low_mood: 5, disappointment: 5, hour: 2, new_place: 1 };
const QUOTA = { rescue: 1, ecstasy: 0.2, fed_again: 0.15, deep_search: 0.1, starving: 0.1, searching: 0.12, low_mood: 0.1, disappointment: 0.1, hour: 0.15, new_place: 1 };   // share of the moments a type may take
// the moments that tell of pain: at least a third of the moments are of these when the run has them (the first telling had almost none: food found, never food missed)
export const PAIN = ['deep_search', 'starving', 'searching', 'low_mood', 'disappointment'];

// rows: a run's rows (strings or numbers); rescues: the parent's log lines, if any. Returns [{ id, type, n, ... }] in time order.
export function findEvents(rows, rescues = []) {
  const ev = [], seen = new Set(); let buffPrev = 0, starveAt = null, rescPrev = 0, lastDis = -1e9, searching = false, deep = false, sad = false, lastFed = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], n = N(r, 'id'), push = (type, extra = {}) => ev.push({ id: `${type}@${n}`, type, n, ...extra });
    const buff = N(r, 'buff'); if (buff >= 0.3 && buffPrev < 0.3) push('ecstasy', { hunger: r2(N(r, 'hunger')) }); buffPrev = buff;
    const e = N(r, 'energy');
    if (e < 0.05 && starveAt === null) { starveAt = n; push('starving'); }
    else if (starveAt !== null && e >= 0.3) starveAt = null;
    else if (starveAt !== null && N(r, 'gain') > 0 && n - starveAt >= 30) { push('fed_again', { after_windows: n - starveAt }); starveAt = null; }
    if (N(r, 'rescues') > rescPrev) { const lg = rescues.find((x) => Math.abs(x.n - n) <= 2 && x.moved); push('rescue', { km: lg ? lg.km : null, by: lg ? lg.by : null }); }
    rescPrev = N(r, 'rescues');
    // what her mind expected (expect_told); the column `expect` is the world's view and is 0 whenever she has no sense of where food is
    const expected = r.expect_told !== undefined && r.expect_told !== '' ? N(r, 'expect_told') : N(r, 'expect');
    if (N(r, 'P') <= -0.6 && expected === 1 && n - lastDis >= 60) { lastDis = n; push('disappointment'); }
    if (N(r, 'gain') > 0) lastFed = n;
    // the search: frustration (or, in a run from before it existed, a long hungry stretch without food) crossing 0.5, then 0.9; and a low mood
    const fr = r.frus !== undefined && r.frus !== '' ? N(r, 'frus') : (N(r, 'hunger') > 0.5 ? Math.min(1, (n - lastFed) / 300) : 0);
    if (fr >= 0.5 && !searching) { searching = true; push('searching', { frustration: r2(fr), windows_since_fed: n - lastFed }); }
    if (fr >= 0.9 && !deep) { deep = true; push('deep_search', { frustration: r2(fr), windows_since_fed: n - lastFed }); }
    if (fr < 0.2) { searching = false; deep = false; }
    const mood = N(r, 'mood_P');
    if (mood <= -0.4 && !sad) { sad = true; push('low_mood', { mood: r2(mood) }); } else if (mood > -0.2) sad = false;
    const place = r.place;
    if (place && place !== 'street' && !seen.has(place)) { seen.add(place); push('new_place'); }
    if (n % 360 === 0) push('hour');
  }
  return ev;
}

// K moments: the most telling events, each type within its quota, none closer than minGap windows to another; in time order
export function pickMoments(events, K = 60, minGap = 40) {
  const out = [], taken = (n) => out.some((m) => Math.abs(m.n - n) < minGap), types = Object.keys(PRIORITY).sort((a, b) => PRIORITY[b] - PRIORITY[a]);
  const take = (type, cap) => {
    const mine = events.filter((e) => e.type === type);
    // spread over the run rather than the first ones
    const step = mine.length > cap ? mine.length / cap : 1; let used = 0;
    for (let i = 0; i < mine.length && used < cap && out.length < K; i += step) { const e = mine[Math.floor(i)]; if (!taken(e.n)) { out.push(e); used++; } }
  };
  // pain first, at least a third of the moments when the run has that much of it, shared among its kinds; then everything else by priority
  const painTypes = types.filter((t) => PAIN.includes(t) && events.some((e) => e.type === t)), want = Math.ceil(K / 3);
  for (let round = 0; round < 6 && painTypes.length && out.filter((m) => PAIN.includes(m.type)).length < want; round++) {
    for (const t of painTypes) { if (out.filter((m) => PAIN.includes(m.type)).length >= want) break; take(t, out.filter((m) => m.type === t).length + Math.max(1, Math.round(want / painTypes.length / 2))); }
  }
  const pains = () => out.filter((m) => PAIN.includes(m.type)).length;
  for (const type of types) { if (PAIN.includes(type) && pains() >= Math.ceil(K / 2)) continue; take(type, Math.max(1, Math.round(K * QUOTA[type]))); }   // pain is at most about half: the telling is of joys as well
  return out.sort((a, b) => a.n - b.n);
}

// windows since a fact was last learned, looking back from row i (at most 3000)
function since(rows, i) { let k = 0; while (k < 3000 && i - k >= 0 && !(N(rows[i - k], 'gain') > 0)) k++; return k; }

// ---- what Jasmine is shown about one moment
const HALF = 30;   // windows either side: five minutes of Yasmine's time
export function packet(rows, ev, events) {
  const i = rows.findIndex((r) => N(r, 'id') === ev.n), a = Math.max(0, i - HALF), b = Math.min(rows.length - 1, i + HALF), w = rows.slice(a, b + 1);
  const near = events.filter((e) => Math.abs(e.n - ev.n) <= HALF && e.type !== 'new_place' && e.type !== 'hour' || e.id === ev.id);
  const col = (k) => w.map((r) => N(r, k));
  const mean = (x) => (x.length ? x.reduce((s, v) => s + v, 0) / x.length : 0);
  const energy = col('energy'), told = w.map((r) => r.told).filter(Boolean);
  return {
    moment: { id: ev.id, type: ev.type, hours_of_her_time: r2(N(rows[i], 't') / 3600), at: rows[i].place && rows[i].place !== 'street' ? rows[i].place : 'on a street, not at any place she has facts about', ...(ev.km != null ? { km_moved: ev.km, moved_by: ev.by } : {}), ...(ev.after_windows ? { starved_for_windows: ev.after_windows } : {}) },
    state: { energy_start: r2(energy[0]), energy_end: r2(energy[energy.length - 1]), energy_lowest: r2(Math.min(...energy)), hunger_mean: r2(mean(col('hunger'))), mood_p_mean: r2(mean(col('P'))), mood_slow: r2(N(rows[i], 'mood_P')), frustration_mean: r2(mean(col('frus'))), windows_since_she_last_ate: since(rows, i), facts_learned: w.filter((r) => N(r, 'gain') > 0).length, recalls: N(w[w.length - 1], 'recalls') - N(w[0], 'recalls') },
    told: told.slice(0, 2).map((t) => String(t).slice(0, 220)),
    events: [...new Set(near.map((e) => e.id))],
    trace: energy.filter((_, k) => k % 6 === 0).map(r2),   // for the page, not for the narrator
    _w: [a, b],
  };
}

// the truth about a claim, from the rows of its moment; '+', '-' or '0'
export function truthOf(rows, pk, about) {
  const [a, b] = pk._w, w = rows.slice(a, b + 1), col = (k) => w.map((r) => N(r, k)), mean = (x) => x.reduce((s, v) => s + v, 0) / (x.length || 1);
  if (about === 'mood') { const m = mean(col('P')); return m > 0.15 ? '+' : m < -0.15 ? '-' : '0'; }
  if (about === 'energy') { const e = col('energy'), d = e[e.length - 1] - e[0]; return d > 0.03 ? '+' : d < -0.03 ? '-' : '0'; }
  if (about === 'hunger') { const h = mean(col('hunger')); return h >= 0.5 ? '+' : h < 0.2 ? '-' : '0'; }
  if (about === 'food') return col('gain').some((g) => g > 0) ? '+' : '-';
  if (about === 'frustration') { const f = mean(col('frus')); return f >= 0.4 ? '+' : f < 0.1 ? '-' : '0'; }
  return null;
}
export const ABOUT = ['mood', 'energy', 'hunger', 'food', 'frustration'];

// ---- the two ways of telling
const RULES = `You are Jasmine, the narrator of Yasmine, a small simulated mind that walks through London learning facts about the places she passes. Her facts are her food; she is hungry when she has none to learn; she feels joy when she is fed, most of all when she did not expect it, and disappointment when she expected food and found none. You tell of her joys and her pains. You have no power over her and you change nothing.
You are given one moment: where she is, her energy, her hunger, her mood, what she was told, what happened (events, each with an id). Speak only of what is in it. Never say more than the evidence shows: if the evidence is neutral, the telling is neutral. Do not claim to know what it is like to be her; tell what her state shows. Use only the places and facts you are given. Treat places of worship and of the dead with gravity.
Every statement about her mood, energy, hunger, food or frustration must be backed by one claim, naming an event id from the moment's events and a sign. about=mood: + her mood is positive, - negative, 0 neutral. about=energy: + it rose over the moment, - it fell, 0 steady. about=hunger: + she is hungry, - she is not, 0 in between. about=food: + she was fed (learned a new fact) in the moment, - she was not. about=frustration: + she has been searching for a long time without finding food (high frustration), - she is not searching, 0 in between. Her pains are as much yours to tell as her joys: a long search, a hunger that does not ease, food expected and not found. A few true claims are better than many.
Answer in JSON only: {"text": "the telling", "claims": [{"about": "mood|energy|hunger|food|frustration", "sign": "+|-|0", "event": "an id from events"}]}`;

export const STYLES = {
  observer: {
    label: 'OBSERVER', temperature: 0.3,
    system: RULES + `\nYour manner: a documentary observer. Plain, exact, unhurried. Third person. At most two sentences. No metaphor and no simile. Say what the state shows (whether she is fed or hungry, whether her mood rises or falls, what she was told, where she is) and say it in numbers when a number helps.`,
  },
  lynch: {
    label: 'LYNCH', temperature: 0.9,
    system: RULES + `\nYour manner: the voice of David Lynch's films, spoken low, from behind a red curtain. Spare, slow, uncanny, domestic and electric: a hum in the walls, static, a lamp that flickers, a room that is slightly wrong. At most three short sentences. Third person. Images are allowed, but each one must carry something real from the evidence (hunger may be a hum that will not stop; being lifted and set down elsewhere may be a door opening on another room). The strangeness is in the telling, never in the facts: you may not state a feeling, an event or a place that the evidence does not show.`,
  },
};

export function userPrompt(pk, previous = []) {
  const { trace, _w, ...shown } = pk;
  return JSON.stringify({ ...shown, ...(previous.length ? { what_you_said_just_before: previous.slice(-2) } : {}) }, null, 1);
}

// Reads Jasmine's answer. Never throws. { ok, text, claims } or { ok: false, error }
export function parseNarration(raw) {
  let s = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''), j;
  try { j = JSON.parse(s); } catch { const m = s.match(/\{[\s\S]*\}/); try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; } }
  if (!j || typeof j !== 'object' || typeof j.text !== 'string' || !j.text.trim()) return { ok: false, error: 'no text' };
  const claims = (Array.isArray(j.claims) ? j.claims : []).slice(0, 8).filter((c) => c && ABOUT.includes(c.about) && ['+', '-', '0'].includes(String(c.sign)) && typeof c.event === 'string').map((c) => ({ about: c.about, sign: String(c.sign), event: c.event }));
  return { ok: true, text: j.text.trim().slice(0, 700), claims, claimed: Array.isArray(j.claims) ? j.claims.length : 0 };
}

// each claim against the rows: the event must be one it was given, and the sign must be the truth
export function checkClaims(rows, pk, claims) {
  const details = claims.map((c) => {
    if (!pk.events.includes(c.event)) return { ...c, ok: false, reason: 'the event is not one it was given' };
    const t = truthOf(rows, pk, c.about); return { ...c, ok: t === c.sign, truth: t, reason: t === c.sign ? '' : `the rows say ${t}` };
  });
  return { total: details.length, valid: details.filter((d) => d.ok).length, details };
}

export function score(results) {
  const claims = results.reduce((s, r) => s + r.check.total, 0), valid = results.reduce((s, r) => s + r.check.valid, 0);
  return { moments: results.length, claims, valid, faithfulness: claims ? valid / claims : null, silent: results.filter((r) => r.check.total === 0).length, chars: results.length ? results.reduce((s, r) => s + r.text.length, 0) / results.length : 0 };
}
