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

const PLACE = [
  (n, k) => [[`${n}. A ${k}. I do not trust a name that honest.`, 'slip']],
  (n, k) => [[`Right here, ${n}. They say it is a ${k}. They said that about the moon once, too.`, 'dream']],
  (n, k) => [[`Hold on. ${n}. I knew a ${k} like this. It had a back room that was bigger than the front.`, 'dream']],
];

const TRACE = (n, text) => [
  [`Somebody wrote this about ${n}.`, 'trace'],
  [`"${text}"`, 'trace'],
  [`Then they went home. Think about that. They went home, and it was still true.`, 'dream'],
];

export function localNarration({ place, time_of_day, mode = 'drift' }) {
  const segs = [];
  segs.push({ tag: 'dream', text: pick(MUTTER) });
  if (place) {
    const k = place.kind || 'place';
    const review = (place.reviews || [])[0];
    for (const [text, tag] of review ? TRACE(place.name, review.text) : pick(PLACE)(place.name, k)) {
      segs.push({ tag, text });
    }
    const fact = (place.facts || []).find((f) => f.length < 160);
    if (fact) segs.push({ tag: 'fact', text: `${place.name}. ${fact}` });
  }
  // hot: stay on the place, one line of ramble; warm: a place and a ramble; cold: ramble, a little longer
  const rambles = mode === 'place' ? 1 : mode === 'glimpse' ? 1 : 3;
  for (const [text, tag] of Array.from({ length: rambles }, () => pick(DRIFT))) segs.push({ tag, text });
  if (!place && TIME[time_of_day] && Math.random() < 0.4) segs.push({ tag: 'dream', text: TIME[time_of_day] });
  return segs;
}
