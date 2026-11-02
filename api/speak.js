// POST /api/speak  { text, previous?, next? }  ->  audio/mpeg
// Text-to-speech through ElevenLabs with a voice the owner chose there. Returns 503 when not configured, and the
// page then falls back to the phone's own voice.
// `previous` and `next` are the sentences either side of this one: ElevenLabs uses them so the voice carries on
// from one sentence to the next instead of starting fresh each time.
const { json, readBody, hasAccess, timedFetch } = require('./_util');

// eleven_v4_turbo is the current low-latency model (eleven_turbo_v2_5 is deprecated). Override with ELEVENLABS_MODEL.
const MODEL = process.env.ELEVENLABS_MODEL || 'eleven_v4_turbo';

// One delivery for everything: the narrator does not change her voice between subjects.
const SETTINGS = { stability: 0.45, similarity_boost: 0.8, style: 0.4 };

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!hasAccess(req)) return json(res, 401, { error: 'access code required' });
  const key = process.env.ELEVENLABS_API_KEY;
  let voice = process.env.ELEVENLABS_VOICE_ID;
  if (!key || !voice) return json(res, 503, { error: 'tts not configured' });
  let body;
  try {
    body = await readBody(req);
  } catch {
    return json(res, 400, { error: 'bad json' });
  }
  if (body.voice === 'jasmine' && process.env.ELEVENLABS_JASMINE_VOICE_ID) voice = process.env.ELEVENLABS_JASMINE_VOICE_ID;   // Jasmine, the one you talk to, may have a voice of her own
  const text = String(body.text || '').trim().slice(0, 420);
  if (!text) return json(res, 400, { error: 'text required' });
  const previous = String(body.previous || '').trim().slice(-300);
  const next = String(body.next || '').trim().slice(0, 300);

  const call = (attempt) => {
    const payload = { text, model_id: MODEL };
    if (attempt === 0 && previous) payload.previous_text = previous;
    if (attempt === 0 && next) payload.next_text = next;
    if (attempt <= 1) payload.voice_settings = SETTINGS;
    return timedFetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`,
      {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify(payload),
      },
      20000
    );
  };
  try {
    // some models refuse some options: if it is turned down as a bad request, drop the neighbours, then the settings
    let r = await call(0);
    for (let attempt = 1; attempt <= 2 && (r.status === 400 || r.status === 422); attempt++) r = await call(attempt);
    if (!r.ok) {
      // pass ElevenLabs' own reason along (never the key): "voice not found", "quota exceeded", "missing permission"...
      let reason = '';
      try {
        const j = JSON.parse(await r.text());
        const d = j.detail || j;
        reason = typeof d === 'string' ? d : [d.status, d.message].filter(Boolean).join(': ');
      } catch {
        /* no readable body */
      }
      reason = reason.replace(key, '***').slice(0, 200);
      console.error(`elevenlabs ${r.status} model=${MODEL} voice=${voice} ${reason}`);
      return json(res, 502, { error: `tts error ${r.status}${reason ? ' - ' + reason : ''}` });
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('content-type', 'audio/mpeg');
    res.setHeader('cache-control', 'no-store');
    res.end(buf);
  } catch (e) {
    json(res, 502, { error: 'tts failed: ' + (e && e.message) });
  }
};
