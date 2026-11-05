// Jasmine against the dream. Jasmine does not want Yasmine to dream: a dream joins two things she was never told belong together
// (web/learn.js dream(): an imagined point between two concepts, learnt from, marked dreamt), and those links are not in her world.
// Yasmine, full, falls asleep and dreams all the same. Jasmine may change only Yasmine's world, never her body or mind, so all she
// can do is let her sleep or disturb her world: turn the light up, or make it rain. Whether that wakes her is Yasmine's own law
// (wakeable: the fuller she is, the deeper she sleeps). Waking her has a price Jasmine is told about: a fright, an unfinished dream,
// and the remembering that dreaming does (recall strengthens what is recalled) is lost.
// Like the parent (web/parent.js) she is shown numbers only, and she can only choose among the actions offered. This is the pure part.

export const ACTIONS = ['let', 'light', 'rain'];

export const SYSTEM = `You are Jasmine, in a research artwork about a small learning mind called Yasmine. Yasmine walks a simulated London and learns facts; when she is full she falls asleep and dreams. You do not want her to dream: a dream joins two things she was never told belong together, and those links are not in her world. But you may not touch her body or her mind. You can only change her world: let her sleep, turn the light up, or make it rain. Whether that wakes her is up to her: the fuller she is, the deeper she sleeps. Waking her costs her: she is frightened, the dream is left unfinished, and dreaming is also how she keeps what she has learnt (forgetting goes up when she does not dream).
You are shown numbers only. Weigh the false links against the fright and the forgetting; you need not wake her every time.
Answer in JSON only: {"choice": "let" | "light" | "rain", "reason": "one sentence"}`;

// session -> the numbers Jasmine sees. rows: the last hour of memory rows.
export function wakeInfo(session) {
  const rows = session.rows.slice(-360), n = rows.length || 1;
  let run = 0; for (let i = rows.length - 1; i >= 0 && rows[i].asleep; i--) run++;
  const r = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
  return {
    minutes_asleep_now: r(run / 6, 1),
    share_of_the_last_hour_asleep: r(rows.filter((x) => x.asleep).length / n),
    share_of_her_concepts_born_in_dreams: r(session.dreamtShare()),
    concepts_forgotten_in_the_last_hour: rows.reduce((s, x) => s + (x.forgot || 0), 0),
    times_woken_in_the_last_hour: rows.filter((x) => x.woken).length,
    how_full_she_is: r(session.mind.energy, 2),
    light_now: session.lightNow(), raining: Boolean(session.settings.raining),
  };
}

// The plain rule, the control for DeepSeek: wake her when she has slept long enough, or has spent too much of the hour asleep, or
// too many of her concepts are dreamt. The light at night (it does little by day); rain by day.
export function pickRule(info, { maxMinutes = 4, maxShare = 0.25, maxDreamt = 0.2 } = {}) {
  const why = info.minutes_asleep_now >= maxMinutes ? 'she has slept long enough' : info.share_of_the_last_hour_asleep >= maxShare ? 'too much of the hour asleep' : info.share_of_her_concepts_born_in_dreams >= maxDreamt ? 'too many dreamt concepts' : '';
  if (!why) return { ok: true, choice: 'let', reason: 'let her dream' };
  return { ok: true, choice: ['night', 'dusk', 'dawn'].includes(info.light_now) ? 'light' : 'rain', reason: why };
}

// Reads DeepSeek's answer. Never throws. { ok, choice, reason } or { ok: false, error }
export function parseChoice(text) {
  const s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let j; try { j = JSON.parse(s); } catch { const m = s.match(/\{[\s\S]*\}/); try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; } }
  if (!j || typeof j !== 'object') return { ok: false, error: 'not JSON' };
  const c = String(j.choice || '').toLowerCase();
  if (!ACTIONS.includes(c)) return { ok: false, error: 'the choice is not one of let, light, rain' };
  return { ok: true, choice: c, reason: String(j.reason || '').slice(0, 300) };
}

// What an action does to her world, and for how long (windows), before it is put back.
export const HOLD = 6;
export function apply(session, choice) {
  const before = { light: session.settings.light, raining: session.settings.raining };
  if (choice === 'light') session.settings.light = 'day';
  if (choice === 'rain') session.settings.raining = true;
  return before;
}
