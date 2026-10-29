// How her inner state becomes a garden. Pure: state in, a handful of numbers out, so the mapping can be tested and the
// same numbers can later be produced on a server. The picture is her inner weather, not a decoration: every number
// here comes from the mood and the needs.
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

// mood {P,A,D} in [-1,1]; needs {moisture, nutrients, ...} in [0,1]; light: 'night'|'dawn'|'day'|'golden'|'dusk'
export function gardenParams({ mood, needs, light = 'day', bloomCount = 0 }) {
  const { P, A, D } = mood;
  const storm = clamp(-P * 0.8 + Math.max(0, A - 0.4) * 0.4);          // rain and lightning: unhappy and stirred up
  const bloom = clamp(P * 0.9);                                         // flowers: pleasure
  const sway = clamp(0.15 + 0.85 * Math.max(0, A));                     // wind: arousal
  const vigor = clamp((needs.moisture + needs.nutrients) / 2);          // how well the plants stand: the real needs
  const glow = clamp(0.35 + 0.65 * (D + 1) / 2);                        // brightness of the dots: confidence
  const sky = { night: 0, dawn: 0.35, day: 1, golden: 0.7, dusk: 0.3 }[light] ?? 0.5;
  return {
    storm, bloom, sway, vigor, glow, sky,
    thirst: clamp((0.6 - needs.moisture) / 0.6),                        // the glyphs that ask a person for something
    hunger: clamp((0.5 - needs.nutrients) / 0.5),
    moon: light === 'night' || light === 'dusk' || light === 'dawn',
    sun: light === 'day' || light === 'golden',
    flowers: Math.min(bloomCount, 40),
  };
}
