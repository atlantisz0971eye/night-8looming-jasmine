// Talking to Jasmine from the page: a button that listens (the browser's speech recognition), a box to type in, her answer as words on the screen and in a voice, and what she did.
// The page gives this its hands (host): the places and the numbers, and the one thing that carries out a step. What a step may be is decided in web/agent.js, and nothing here can touch Yasmine's body or mind.
// The microphone is on only while TALK is pressed. The browser's own speech service hears the sound (Chrome and Safari send it to their makers' servers); only the words are sent on to Jasmine.
import { askJasmine, plan, describe } from './agent.js';
import { pickVoice, Voice } from './voice.js';

const CJK = /[㐀-鿿぀-ヿ가-힯]/;
const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export function initJasmine(host) {
  const $ = (id) => document.getElementById(id);
  const talk = $('jas-talk'), text = $('jas-text'), send = $('jas-send'), note = $('jas-note'), say = $('jas-say'), lang = $('jas-lang'), codeRow = $('jas-code-row'), codeIn = $('jas-code');
  if (!talk || !text) return null;
  const history = []; let busy = false, rec = null, listening = false, fade = null;
  lang.value = /^zh/i.test(navigator.language || '') ? 'zh-CN' : 'en-GB';
  const setNote = (t) => { note.textContent = t; };
  const caption = (t, ms) => { say.textContent = t; say.classList.toggle('on', Boolean(t)); clearTimeout(fade); if (t) fade = setTimeout(() => say.classList.remove('on'), ms ?? Math.max(6000, t.length * 110)); };

  // Her voice: ElevenLabs through /api/speak (the same access code, and ELEVENLABS_JASMINE_VOICE_ID if the owner set a voice for her, else the narrator's), and when that cannot be had
  // the browser's own voice, with the reason shown, so that a silent or different voice is never a mystery.
  const voice = new Voice({ getCode: host.code });
  function localSpeak(t) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t), vs = speechSynthesis.getVoices(), zh = CJK.test(t);
    const v = zh ? vs.find((x) => /^zh/i.test(x.lang)) : pickVoice(vs);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = zh ? 'zh-CN' : 'en-GB';
    u.rate = 0.95; u.pitch = 0.9; speechSynthesis.speak(u);
  }
  async function speak(t) {
    if (!t) return;
    voice.stop(); let why = '';
    try {
      const r = await fetch('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json', 'x-ants-code': host.code() }, body: JSON.stringify({ text: t, voice: 'jasmine' }) });
      if (r.ok) { const url = URL.createObjectURL(await r.blob()); voice.el = voice.el || new Audio(); voice.el.src = url; voice.el.onended = () => URL.revokeObjectURL(url); await voice.el.play(); return; }
      const j = await r.json().catch(() => ({})); why = j.error || 'status ' + r.status;
    } catch (e) { why = String((e && e.message) || e); }
    setNote(note.textContent + `\n· ElevenLabs voice not used (${why.slice(0, 140)}): the browser's voice instead`);
    localSpeak(t);
  }

  async function submit(utterance) {
    utterance = String(utterance || '').trim(); if (!utterance || busy) return;
    const code = host.code();
    if (!code) { codeRow.hidden = false; setNote('Jasmine needs the access code.'); codeIn.focus(); return; }
    busy = true; talk.disabled = send.disabled = true; setNote('…'); caption('“' + utterance + '”', 3000);
    try {
      const cands = await host.cands(), r = await askJasmine({ utterance, state: host.state(), cands, history, code });
      if (!r.ok) {
        if (r.status === 401) { codeRow.hidden = false; setNote('The access code is not right.'); }
        else setNote(r.error || 'Jasmine did not answer.');
        return;
      }
      const { steps, notes } = plan(r.actions, cands), did = [], failed = [];
      for (const s of steps) { try { did.push(describe(s) + (await host.apply(s) || '')); } catch (e) { failed.push(String(e.message || e)); } }
      // what she says is true of what happened: if she asked for something and none of it was done (or one thing failed), her own words are not spoken, the failure is
      const asked = r.actions.length + r.dropped.length > 0, why = [...failed, ...(asked && !steps.length ? [...notes, ...r.dropped.map((d) => d.why || String(d))] : [])];
      const said = why.length ? (CJK.test(utterance) ? '没有做成：' : 'Not done: ') + why.join(CJK.test(utterance) ? '；' : '; ') : r.say;
      const lines = [...did.map((d) => '→ ' + d), ...failed.map((n) => '✗ ' + n), ...notes.map((n) => '· ' + n), ...r.dropped.map((d) => '· ' + (d.why || d))];
      setNote(lines.join('\n') || 'no action'); caption(said); speak(said);
      history.push({ you: utterance, say: said }); if (history.length > 12) history.shift();
      text.value = ''; if (steps.length && !failed.length && host.done) host.done();
    } catch (e) { setNote('Jasmine failed: ' + (e.message || e)); }
    finally { busy = false; talk.disabled = send.disabled = false; }
  }

  function toggleListen() {
    if (!SR) { setNote('This browser cannot listen; type instead.'); return; }
    if (listening) { try { rec.stop(); } catch { /* already stopped */ } return; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    rec = new SR(); rec.lang = lang.value; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { let t = '', fin = false; for (const r of e.results) { t += r[0].transcript; if (r.isFinal) fin = true; } text.value = t; if (fin) submit(t); };
    rec.onerror = (e) => setNote(e.error === 'not-allowed' ? 'The microphone is not allowed for this page.' : e.error === 'no-speech' ? 'Nothing heard.' : 'Could not listen: ' + e.error);
    rec.onend = () => { listening = false; talk.classList.remove('on'); talk.textContent = 'TALK'; };
    try { rec.start(); listening = true; talk.classList.add('on'); talk.textContent = 'LISTENING…'; setNote(''); } catch (e) { setNote('Could not listen: ' + (e.message || e)); }
  }

  talk.onclick = () => { voice.unlock(); toggleListen(); };   // a phone plays sound only from what a tap started
  send.onclick = () => { voice.unlock(); submit(text.value); };
  text.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') submit(text.value); });   // typing here is not a shortcut for the page
  codeIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { host.setCode(codeIn.value.trim()); codeIn.value = ''; codeRow.hidden = true; setNote('Code kept on this device. Ask again.'); } });
  codeRow.hidden = Boolean(host.code());
  if (!SR) talk.title = 'this browser cannot listen';
  return { submit, toggleListen };
}
