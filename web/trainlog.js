// A real training log read through Yasmine's own laws. Each step of the training is a window of hers: its loss is her error; the samples the model has
// not seen before are food (information), and what the trainer knows of how many unseen ones remain is her food map. Everything that follows is the
// code of her mind (web/learn.js), unchanged: the old appraisal of the loss (Dynamics: learning progress, spike, confidence) and the new feeling
// about food (Mind.appraise: hunger, frustration, ecstasy, mood, the potential-based reward). Nothing here is fitted to the log. See web/mapping.js.
// log rows: step, train_loss, val_loss, grad_norm, fresh (samples in the batch never seen before), unseen_left (samples never seen, after this step's batch).
import { Mind, Dynamics } from './learn.js';

const N = (r, k) => Number(r[k]) || 0;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function adaptTraining(rows, { sampleValue = 0.5, patienceScale = 300 } = {}) {
  const mind = new Mind({ seed: 1 }), p = mind.p, dyn = new Dynamics(), dynVal = new Dynamics();   // the second reads the validation loss, as she might if she were told it
  let bestVal = Infinity, sinceBest = 0, phi = mind.aff.phi;
  return rows.map((r, i) => {
    const step = N(r, 'step'), loss = N(r, 'train_loss'), val = N(r, 'val_loss'), fresh = N(r, 'fresh');
    const o = dyn.update(loss, 0), ov = dynVal.update(val, 0);
    if (val < bestVal - 1e-3) { bestVal = val; sinceBest = 0; } else sinceBest++;
    // what she expects is what she knew before this step: whether unseen samples were left after the step before (new data arriving unannounced is not expected)
    const gain = fresh * sampleValue, expect = (i > 0 ? N(rows[i - 1], 'unseen_left') : 1) > 0 ? 1 : 0;
    const h = mind.hungerNow(), af = mind.appraise(gain, expect, h);
    mind.energy = clamp(mind.energy + p.eFact * gain - p.eBase, 0, 1);
    const phiNew = -(mind.hungerNow() + mind.aff.frus), reward = p.rewardScale * (phiNew - phi); phi = phiNew;
    return {
      step, energy: mind.energy, hunger: mind.hungerNow(), frus: mind.aff.frus, buff: mind.aff.buff, ecstasy: af.ecstasy,
      P: af.P, A: af.A, D: af.D, moodP: af.mood.P, moodA: af.mood.A, moodD: af.mood.D,
      P_old: o.P, A_old: o.A, D_old: o.D, moodP_old: o.mood.P, progress: o.progress,
      P_val: ov.P, A_val: ov.A, progress_val: ov.progress, reward,
      patience: clamp(sinceBest / patienceScale, 0, 1), grad_norm: N(r, 'grad_norm'), train_loss: loss, val_loss: val, fresh,
    };
  });
}
