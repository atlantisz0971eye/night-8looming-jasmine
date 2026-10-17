// Offline narrator. Used when no model is available, so the voice still never goes quiet.
// It is crude on purpose: random recombination of prewritten lines in the same manner as the real thing.

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const MUTTER = ['Mm.', 'Hold on.', 'Now, listen.', 'Where was I.', 'No, wait.', 'There it is.', 'Huh.', 'Sure.'];

const DRIFT = [
  ['You are walking the way a letter walks, face up, unsure who is going to open it.', 'dream'],
  ['I once knew a man who counted his own steps and was never satisfied with the total.', 'dream'],
  ['The pavement here was laid by someone who is now asleep, and the cracks are their handwriting.', 'dream'],
  ['Every window you pass is a small television showing a room that does not know it is on.', 'dream'],
  ['Somebody told me the light changes a little before the hour. Or after. Something about the hour.', 'slip'],
  ['You have been walking for, what, twenty minutes. Thirty. The clock and I disagree.', 'slip'],
  ['Keep your hands where I can see them. No. Where you can see them. It is a habit.', 'slip'],
  ['There is a door in every wall in this city and most of them are painted to look like walls.', 'dream'],
  ['The pigeons are not looking at you. They are looking at what is standing behind you, patiently.', 'dream'],
  ['A street is just a long sentence that nobody finishes. We are somewhere in the middle of it.', 'dream'],
  ['I had a coffee once that tasted like a Tuesday. I still think about that Tuesday.', 'dream'],
  ['The wind carries messages and drops most of them. You will catch one. Not this one.', 'dream'],
  ['Count the chimneys. Go on. Now count them again. Funny, isn\'t it. It is never the same number.', 'dream'],
  ['Your shadow is walking a half step ahead of you. I would let it. It seems to know the way.', 'dream'],
  ['Mm. That smell. Somebody is frying onions behind a wall and has been since nineteen eighty-one.', 'slip'],
];

const TIME = {
  morning: 'The morning has the look of something that has not decided what to be yet.',
  afternoon: 'Afternoon. The hour where nothing is happening very loudly.',
  evening: 'Evening comes in sideways. Notice that. It never uses the front door.',
  night: 'It is night, and the city has taken its face off to let it breathe.',
};

const PLACE_LINES = [
  (c) => `I am over by ${c.places}, ${c.from} ${c.direction} of you. Nobody has to come.`,
  (c) => `There is ${c.places}, ${c.direction} of you, ${c.from} off. I will sit here a while.`,
  (c) => `${c.places}. ${c.from} ${c.direction}. That is where I am, if you were wondering.`,
];

// The offline voice: no model, so no continuity beyond what is written here. It still settles at the hottest place
// near you, so the map can be tried without any keys.
export function localTurn(ctx = {}) {
  const sentences = [pick(MUTTER)];
  const n = ctx.narrator || {};
  const candidates = ctx.candidates || [];
  let go = 'keep';
  if (!n.at && candidates.length) {
    const c = candidates[0];
    go = c.id;
    sentences.push(pick(PLACE_LINES)({ places: c.name, from: `${c.distance_m} m`, direction: c.direction }));
  }
  // drift through two of the places around, naming them, so the map has a trajectory to follow even offline
  const around = (ctx.places_around || []).slice(0, 12);
  if (around.length >= 2) {
    const a = around.splice(Math.floor(Math.random() * around.length), 1)[0];
    const b = around[Math.floor(Math.random() * around.length)];
    sentences.push(`Past ${a.name}, then on towards ${b.name}.`);
  }
  sentences.push(...Array.from({ length: 2 }, () => pick(DRIFT)[0]));
  if (TIME[ctx.time_of_day] && Math.random() < 0.4) sentences.push(TIME[ctx.time_of_day]);
  return { say: sentences.join(' '), go_to: go, thread: '' };
}
