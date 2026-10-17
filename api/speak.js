// POST /api/speak  { text, tag }  ->  audio/mpeg
// Text-to-speech through ElevenLabs with a voice the owner designed there. Returns 503 when not
// configured, and the page then falls back to the browser's own voices.
const { json, readBody, hasAccess, timedFetch } = require('./_util');

const MODEL = process.env.ELEVENLABS_MODEL || 'eleven_turbo_v2_5';

// Looser, rougher delivery for slips and dreams.
const SETTINGS = {
  fact: { stability: 0.45, similarity_boost: 0.8, style: 0.35 },
  trace: { stability: 0.4, similarity_boost: 0.8, style: 0.45 },
  slip: { stability: 0.3, similarity_boost: 0.8, style: 0.55 },
  dream: { stability: 0.25, similarity_boost: 0.8, style: 0.7 },
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!hasAccess(req)) return json(res, 401, { error: 'access code required' });
  const key = process.env.ELEVENLABS_API_KEY;
  const voice = process.env.ELEVENLABS_VOICE_ID;
  if (!key || !voice) return json(res, 503, { error: 'tts not configured' });
  let body;
  try {
    body = await readBody(req);
  } catch {
    return json(res, 400, { error: 'bad json' });
  }
  const text = String(body.text || '').trim().slice(0, 420);
  if (!text) return json(res, 400, { error: 'text required' });
  const settings = SETTINGS[body.tag] || SETTINGS.fact;
  try {
    const r = await timedFetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`,
      {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: MODEL, voice_settings: settings }),
      },
      20000
    );
    if (!r.ok) return json(res, 502, { error: 'tts error ' + r.status });
    const buf = Buffer.from(await r.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('content-type', 'audio/mpeg');
    res.setHeader('cache-control', 'no-store');
    res.end(buf);
  } catch (e) {
    json(res, 502, { error: 'tts failed: ' + (e && e.message) });
  }
};
