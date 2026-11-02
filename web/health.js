// The first line of defence, in code and not in a language model: every number in the mind must be finite and inside the
// range it is defined for. When one is not (the strength overflow once was), it is pulled back, counted, and named, so a
// bug shows up as a count in the memory rows instead of as a mind that has quietly gone wrong.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const bad = (v) => !Number.isFinite(v);

// Checks the mind; repairs what it can. Returns { fixed, issues: [string] } (issues name the field, at most a few of them).
export function checkMind(mind, { deep = false } = {}) {
  const issues = []; let fixed = 0;
  const fix = (what) => { fixed++; if (issues.length < 6 && !issues.includes(what)) issues.push(what); };
  const range = (obj, key, lo, hi, dflt, what) => { const v = obj[key]; if (bad(v)) { obj[key] = dflt; fix(what + ' not finite'); } else if (v < lo || v > hi) { obj[key] = clamp(v, lo, hi); fix(what + ' out of range'); } };
  range(mind, 'energy', 0, 1, 0.5, 'energy');
  for (const n of mind.gng.nodes) {
    range(n, 'S', 0, 1, 0.5, 'strength'); range(n, 'reinf', 0, 50, 0, 'reinforcement'); range(n, 'heat', 0, 50, 0, 'heat'); range(n, 'tag', 0, 2, 0, 'emotional tag');
    if (deep) for (let i = 0; i < n.w.length; i++) if (bad(n.w[i])) { n.w[i] = 0; fix('concept vector not finite'); }
  }
  if (deep) for (const row of mind.predictor.W) for (let i = 0; i < row.length; i++) if (bad(row[i])) { row[i] = 0; fix('predictor weight not finite'); }
  for (const k of ['P', 'A', 'D', 'hunger']) if (mind.state && bad(mind.state[k])) { mind.state[k] = 0; fix(k + ' not finite'); }
  if (mind.aff) {   // the feelings about food
    range(mind.aff, 'frus', 0, 1, 0, 'frustration'); range(mind.aff, 'phi', -2, 0, 0, 'need potential');
    range(mind.aff, 'buff', 0, 1, 0, 'buff'); range(mind.aff, 'acc', 0, 1, 0.5, 'food prediction accuracy');
    for (const k of ['P', 'A', 'D']) range(mind.aff.mood, k, -1, 1, 0, 'food mood ' + k);
  }
  if (bad(mind.err)) { mind.err = 0.1; fix('error not finite'); }
  return { fixed, issues };
}
