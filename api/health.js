// Tells the page which optional features are switched on. Never returns key values.
const { json, hasAccess } = require('./_util');
const quota = require('./_quota');

module.exports = async (req, res) => {
  const unlocked = hasAccess(req);
  const pub = unlocked ? { open: false } : await quota.publicStatus();
  json(res, 200, {
    code_required: Boolean(process.env.ANTS_ACCESS_CODE),
    unlocked,
    public: pub,   // without the code: may the public talk and hear the narration today, and how much
    model: (unlocked || pub.open) && Boolean((process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL) || process.env.DEEPSEEK_API_KEY || process.env.ANTHROPIC_API_KEY),
    tts: unlocked && Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID),
  });
};
