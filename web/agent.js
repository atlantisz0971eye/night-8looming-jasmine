// The page's side of Jasmine, the one you talk to (the model is asked by api/jasmine.js; see api/_agent.js for what she may ask for). Pure apart from the one fetch.
// What comes back is words and a short list of actions. Here the list is checked a second time and turned into steps the page can carry out:
// a place becomes a point on the map; "feed" goes to the place Jasmine chose out of her own knowledge (never one that Yasmine has been to), or, if she named none, to the one the code picks from her map of facts;
// "starve" is decided by the code; and anything that is not on the short list is dropped.
// There is no step for Yasmine's body or mind. Jasmine moves the world, and what happens to her there is hers.
import { findCandidate, pickFeed, pickStarve } from './places.js';

const LIGHTS = ['auto', 'night', 'dawn', 'day', 'golden', 'dusk'];
// A dream is her own recall and replay (it changes her memory and costs energy): a step only when the person asked for it in their own words. The same check as api/_agent.js (asksForDream).
export const DREAM_WORDS = /dream|sleep|nap\b|rêv|songe|dorm|sueñ|soñ|sogn|sonh|traum|träum|schlaf|droom|slaap|сон|сни|сны|спать|усн|حلم|نوم|rüya|uyu|梦|夢|睡|眠|꿈|잠|ゆめ|ねむ/i;
const flat = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function asksForDream(because, utterance) { const b = flat(because), u = flat(utterance); return b.length >= 2 && u.includes(b) && DREAM_WORDS.test(b); }
const r3 = (x) => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null);

// the numbers she is told of how Yasmine is (a view as the page draws it: V() in garden.js)
export function stateOf(v, extra = {}) {
  const l = (v && v.last) || {}, m = l.mood || {};
  return { energy: r3(l.energy), hunger: r3(l.hunger), pleasure: r3(m.P), arousal: r3(m.A), known: l.known ?? null, place: v && v.placeName || '', light: v && v.settings && v.settings.light || '', raining: Boolean(v && v.settings && (v.settings.raining ?? false)), pace: v && v.speed != null ? r3(v.speed) : null, dream_ready_in_windows: v && Number.isFinite(v.dreamReadyIn) ? v.dreamReadyIn : null, ...extra };
}

import { paidHeaders } from './visitor.js';

export async function askJasmine({ utterance, state, cands, history = [], twin = null, visited = [], code = '', fetcher = (typeof fetch === 'function' ? fetch : null), url = '/api/jasmine' }) {
  const candidates = cands.map((c) => ({ id: c.id, name: c.name, kind: c.kind, km: c.km, visited: Boolean(c.visited), visited_why: c.visited_why || '', food: c.food, facts_within_500m: c.facts_within_500m, articles_within_500m: c.articles_within_500m ?? null, basis: c.basis || '' }));
  let r;
  try { r = await fetcher(url, { method: 'POST', headers: { 'content-type': 'application/json', ...paidHeaders(code) }, body: JSON.stringify({ utterance, state, candidates, history: history.slice(-8), twin, visited }) }); }
  catch (e) { return { ok: false, status: 0, error: 'could not reach Jasmine: ' + (e.message || e) }; }
  let j = {}; try { j = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) return { ok: false, status: r.status, error: j.error || 'status ' + r.status, quota: j.quota || null };
  return { ok: true, say: String(j.say || ''), actions: Array.isArray(j.actions) ? j.actions : [], dropped: Array.isArray(j.dropped) ? j.dropped : [] };
}

export const foodWords = (c) => (c.basis === 'knowledge' ? 'chosen from Jasmine\'s own knowledge of the place, not from a number'
  : c.facts_within_500m == null ? 'nothing is known of how much there is to learn there'
  : c.basis === 'estimate' ? `about ${c.facts_within_500m} facts still to be told within 500 m (estimated from ${c.articles_within_500m} Wikipedia articles there)`
  : `${c.facts_within_500m} facts still to be told within 500 m`);

// actions -> { steps, notes }. step: { kind: 'move', dest: { lat, lon, name }, why } | { kind: 'light'|'rain', value } | { kind: 'pause'|'resume' } | { kind: 'dream', because }.
// cands: the places she was given; utterance: what the person said (a dream needs their own words for it). There is no pace: how fast she walks is her body's.
export function plan(actions, cands, { utterance = '' } = {}) {
  const steps = [], notes = []; let placed = false;
  for (const a of Array.isArray(actions) ? actions : []) {
    if (steps.length >= 3) { notes.push('more than three actions'); break; }
    const d = String((a && a.do) || '');
    if (d === 'move' || d === 'feed' || d === 'starve') {
      if (placed) { notes.push('only one place at a time'); continue; }
      let c = null;
      const own = d === 'feed' ? Boolean(a.cand || a.lat !== undefined) : a.own === true;   // a place she chose herself (a person's choice of place is not held to where Yasmine has been)
      if (d === 'move' || (d === 'feed' && (a.cand || a.lat !== undefined))) {
        if (a.cand) c = findCandidate(cands, a.cand);
        if (!c && Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lon)) && a.lat !== null && a.lon !== null) c = { name: String(a.name || '').slice(0, 100), lat: Number(a.lat), lon: Number(a.lon), facts_within_500m: null, food: 'unknown', basis: own ? 'knowledge' : '' };
        if (!c) { notes.push('that place was not found'); continue; }
        if (own && c.visited) { notes.push(`${c.name} is somewhere she has already been (${c.visited_why || 'she has been there'})`); continue; }
      } else {
        c = d === 'feed' ? pickFeed(cands) : pickStarve(cands);
        if (!c) { notes.push(d === 'feed' ? 'there is no place with more to eat than here' : 'there is no place with less to eat than here'); continue; }
      }
      if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon) || Math.abs(c.lat) > 85 || Math.abs(c.lon) > 180) { notes.push('not a place on the map'); continue; }
      steps.push({ kind: 'move', dest: { lat: c.lat, lon: c.lon, name: c.name }, why: `${c.name}${d === 'move' ? '' : ' (' + d + ')'}, ${foodWords(c)}`, ...(own ? { own: true } : {}) }); placed = true;
    } else if (d === 'light' && LIGHTS.includes(String(a.value))) steps.push({ kind: 'light', value: String(a.value) });
    else if (d === 'rain' && typeof a.value === 'boolean') steps.push({ kind: 'rain', value: a.value });
    else if (d === 'pause' || d === 'resume') steps.push({ kind: d });
    else if (d === 'dream') { if (asksForDream(a.because, utterance)) steps.push({ kind: 'dream', because: String(a.because).slice(0, 200) }); else notes.push('a dream only when the person asks for one in their own words'); }
    else notes.push('"' + d + '" is not something Jasmine can do');
  }
  return { steps, notes };
}

export const describe = (s) => (s.kind === 'move' ? `put her down at ${s.why}` : s.kind === 'light' ? `light: ${s.value}` : s.kind === 'rain' ? (s.value ? 'rain on' : 'rain off') : s.kind === 'pause' ? 'paused' : s.kind === 'dream' ? `a dream, asked for (“${s.because}”)` : 'let her go on');
