// The parent: when she has been starving for a while with nothing to eat, someone who can see the whole map may put her down
// somewhere there is food. This is the pure part: what the parent is asked, how its answer is read, and the plain rule that
// stands in for it. Like the supervisor it is shown numbers only (no names, no positions, nothing she remembers), and it can
// only choose among places the code has already picked: it cannot name a place of its own, and it cannot feed her.

export const SYSTEM = `You are the parent of a small learning system called Yasmine's mind, inside a research project about whether a machine can form a symbiotic relationship with people. She walks a simulated route through London and learns facts about the places she passes; the facts are her food. She has been starving for some time and nothing around her is left to learn. You can put her down in one of a few places where there is still food, or leave her to look for herself.
You are shown numbers only: how long she has been starving, what she has eaten lately, how many times she has been moved before, and for each place you may choose, how much there is still to learn within 500 m, how far it is from her, and how much of the ground around it she has already walked. You do not see names or positions. Moving her is a real intervention and costs her the walk: do it when she cannot reach food herself, not whenever she is hungry. Choose a place by its id, or 0 to leave her.
Answer in JSON only: {"choice": number, "reason": "one sentence"}`;

// info: what the code gives; cands: [{ id, left, km, walked }]
export function rescuePrompt(info, cands) {
  return JSON.stringify({ ...info, places: cands.map((c) => ({ id: c.id, facts_left_within_500m: c.left, km_from_her: c.km, share_of_ground_around_it_already_walked: c.walked })) }, null, 1);
}

// Reads the answer. Never throws. { ok, choice (an id or 0), reason } or { ok: false, error }
export function parseChoice(text, ids) {
  let s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let j; try { j = JSON.parse(s); } catch { const m = s.match(/\{[\s\S]*\}/); try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; } }
  if (!j || typeof j !== 'object') return { ok: false, error: 'not JSON' };
  const c = Number(j.choice);
  if (!Number.isInteger(c) || (c !== 0 && !ids.includes(c))) return { ok: false, error: 'the choice is not one of the places offered' };
  return { ok: true, choice: c, reason: String(j.reason || '').slice(0, 300) };
}

// The plain rule, the control for the parent: the place with the most food. Ties go to the nearer.
export function pickRule(cands) {
  let best = null;
  for (const c of cands) if (!best || c.left > best.left || (c.left === best.left && c.km < best.km)) best = c;
  return best ? { ok: true, choice: best.id, reason: 'the richest place' } : { ok: true, choice: 0, reason: 'nowhere with food' };
}
