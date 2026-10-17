// Tells the page which optional features are switched on. Never returns key values.
const { json, hasAccess } = require('./_util');

module.exports = async (req, res) => {
  const unlocked = hasAccess(req);
  json(res, 200, {
    code_required: Boolean(process.env.ANTS_ACCESS_CODE),
    unlocked,
    model: unlocked && Boolean((process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL) || process.env.DEEPSEEK_API_KEY || process.env.ANTHROPIC_API_KEY),
    tts: unlocked && Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID),
    google: unlocked && Boolean(process.env.GOOGLE_PLACES_API_KEY),
  });
};
