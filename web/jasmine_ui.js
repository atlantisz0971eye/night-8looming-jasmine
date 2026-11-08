// Talking to Jasmine, Yasmine's twin, from the page: a button that listens (the browser's speech recognition), a box to type in, an OPEN MIC switch for a room, her answer as words on the screen
// and in a voice, and what she did. The page gives this its hands (host): the places, the numbers, the twin's packet of everything about Yasmine, and the one thing that carries out a step.
// What a step may be is decided in web/agent.js, and nothing here can touch Yasmine's body or mind.
// The microphone is on only while TALK says LISTENING, or while OPEN MIC is on (and then MIC OPEN is written at the top of the screen whatever else is shown). The browser's own speech service
// hears the sound (Chrome and Safari send it to their makers' servers); only the words are sent on, to Jasmine's model (DeepSeek), with what she knows of Yasmine.
import { askJasmine, plan, describe, DREAM_WORDS } from './agent.js';
import { pickVoice, Voice } from './voice.js';
import { neural } from './neural_voice.js';

const CJK = /[㐀-鿿぀-ヿ가-힯]/;
const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const OPEN_GAP_MS = 4000, OPEN_PER_MIN = 6;   // an open microphone: not more than one question in 4 s, and six in a minute (each one is paid for)

export function initJasmine(host) {
  const $ = (id) => document.getElementById(id);
  const talk = $('jas-talk'), text = $('jas-text'), send = $('jas-send'), note = $('jas-note'), say = $('jas-say'), lang = $('jas-lang'), codeRow = $('jas-code-row'), codeIn = $('jas-code'), openSw = $('jas-open'), live = $('jas-live');
  if (!talk || !text) return null;
  const history = [], asked = []; let busy = false, rec = null, listening = false, fade = null, speaking = false, openMic = false, lastAsk = 0, lastSaid = '';
  lang.value = /^zh/i.test(navigator.language || '') ? 'zh-CN' : 'en-GB';
  // her voice: the phone's, or the one downloaded into this browser (web/neural_voice.js); what is happening to the download is shown beside it
  const voiceSel = $('jas-voice'), voiceState = $('jas-voice-state');
  if (voiceSel) {
    voiceSel.value = neural.wanted() ? 'neural' : 'phone';
    voiceSel.onchange = () => neural.want(voiceSel.value === 'neural');
    const show = ({ state, progress, error }) => { if (voiceState) voiceState.textContent = !neural.wanted() ? '' : state === 'loading' ? `downloading ${Math.round(progress * 100)}%` : state === 'ready' ? 'ready' : state === 'failed' ? `could not load (${error}): the phone's voice` : ''; };
    neural.onChange(show); show({ state: neural.state, progress: neural.progress, error: neural.error });
  }
  // the scrollback in TALK: what was said to her, what was done, and what she said; and, under it, a line of what is happening now (status)
  const entries = [{ cls: 'dim', t: note.textContent.trim() }]; let status = '';
  const render = () => { note.textContent = ''; for (const e of status ? [...entries, { cls: '', t: status }] : entries) { const d = document.createElement('div'); if (e.cls) d.className = e.cls; d.textContent = e.t; note.appendChild(d); } note.scrollTop = note.scrollHeight; };
  const setNote = (t) => { status = t; render(); };
  const log = (cls, t) => { entries.push({ cls, t }); if (entries.length > 80) entries.splice(1, entries.length - 80); render(); };
  const caption = (t, ms) => { say.textContent = t; say.classList.toggle('on', Boolean(t)); clearTimeout(fade); if (t) fade = setTimeout(() => say.classList.remove('on'), ms ?? Math.max(6000, t.length * 110)); };

  // Her voice: ElevenLabs through /api/speak (the same access code, and ELEVENLABS_JASMINE_VOICE_ID if the owner set a voice for her, else the narrator's), and when that cannot be had
  // the browser's own voice, with the reason shown, so that a silent or different voice is never a mystery. The promise ends when she has finished speaking.
  const voice = new Voice({ getCode: host.code });
  const localSpeak = async (t) => { if (neural.active() && !CJK.test(t)) { try { return await neural.say(t); } catch { /* the phone's voice, then */ } } return phoneSpeak(t); };   // the downloaded voice speaks English only
  const phoneSpeak = (t) => new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t), vs = speechSynthesis.getVoices(), zh = CJK.test(t);
    const v = zh ? vs.find((x) => /^zh/i.test(x.lang)) : pickVoice(vs);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = zh ? 'zh-CN' : 'en-GB';
    u.rate = 0.95; u.pitch = 0.9; u.onend = u.onerror = () => resolve(); speechSynthesis.speak(u);
    setTimeout(resolve, 5000 + t.length * 250);   // a voice that never finishes must not keep the microphone shut
  });
  async function speak(t) {
    if (!t) return;
    voice.stop(); let why = ''; lastSaid = t; speaking = true; stopRec();
    try {
      try {
        const r = await fetch('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json', 'x-ants-code': host.code() }, body: JSON.stringify({ text: t, voice: 'jasmine' }) });
        if (r.ok) {
          const url = URL.createObjectURL(await r.blob()); voice.el = voice.el || new Audio(); voice.el.src = url;
          await new Promise((resolve, reject) => { voice.el.onended = () => { URL.revokeObjectURL(url); resolve(); }; voice.el.onerror = () => reject(new Error('the audio could not be played')); voice.el.play().catch(reject); setTimeout(resolve, 8000 + t.length * 300); });
          return;
        }
        const j = await r.json().catch(() => ({})); why = j.error || 'status ' + r.status;
      } catch (e) { why = String((e && e.message) || e); }
      log('dim', `· ElevenLabs voice not used (${why.slice(0, 140)}): the browser's voice instead`);
      await localSpeak(t);
    } finally { speaking = false; if (openMic) setTimeout(startRec, 500); }
  }

  async function submit(utterance) {
    utterance = String(utterance || '').trim(); if (!utterance || busy) return;
    const code = host.code();
    // without the code she still answers, within the free allowance; the server says when that is not so
    busy = true; talk.disabled = send.disabled = true; log('you', '› ' + utterance); setNote('…'); caption('“' + utterance + '”', 3000);
    try {
      const cands = await host.cands(), twin = host.twin ? await host.twin() : null, visited = host.visited ? await host.visited() : [], r = await askJasmine({ utterance, state: host.state(), cands, history, twin, visited, code });
      if (!r.ok) {
        setNote(''); if (r.status === 401) { codeRow.hidden = false; log('bad', code ? 'The access code is not right.' : 'Jasmine needs the access code.'); if (!code) codeIn.focus(); }
        else if (r.status === 429 && r.quota === 'gap') log('bad', 'Too fast: give her a moment.');
        else if (r.status === 429) log('bad', r.quota === 'site' ? 'Jasmine is resting: the free conversations for today are used up. She is back tomorrow.' : 'That is all the free conversation for today. She is back tomorrow.');
        else log('bad', r.error || 'Jasmine did not answer.');
        return;
      }
      const { steps, notes } = plan(r.actions, cands, { utterance }), did = [], failed = [];
      for (const s of steps) {
        try {
          // a place she chose out of her own knowledge is looked at before Yasmine is put there: not somewhere she has been, and not a place where Wikipedia has almost nothing (host.check)
          let seen = '';
          if (s.own && host.check) {
            const k = await host.check(s.dest);
            if (k.visited) { failed.push(`${s.dest.name} is somewhere she has already been (${k.why})`); continue; }
            if (k.thin) { failed.push(`only ${k.count} Wikipedia article${k.count === 1 ? '' : 's'} within 500 m of ${s.dest.name}: she was not put there`); continue; }
            seen = k.count == null ? ' (the Wikipedia probe did not answer: not checked)' : ` (${k.count} Wikipedia articles within 500 m)`;
          }
          did.push(describe(s) + seen + (await host.apply(s) || ''));
        } catch (e) { failed.push(String(e.message || e)); }
      }
      // what she says is true of what happened: if she asked for something and none of it was done (or one thing failed), her own words are not spoken, the failure is
      const wanted = r.actions.length + r.dropped.length > 0, why = [...failed, ...(wanted && !steps.length ? [...notes, ...r.dropped.map((d) => d.why || String(d))] : [])];
      // a dream that was had is always said aloud, so that what the room hears matches what happened: her own words if they say so, else a plain line
      const dreamt = did.some((d) => d.startsWith('a dream')), zh = CJK.test(utterance);
      const said = (why.length ? (zh ? '没有做成：' : 'Not done: ') + why.join(zh ? '；' : '; ') : r.say) + (dreamt && !DREAM_WORDS.test(r.say) ? (zh ? ' 她要做梦了。' : ' She is going to dream now.') : '');
      setNote('');
      for (const d of did) log('did', '→ ' + d);
      for (const n of failed) log('bad', '✗ ' + n);
      for (const n of notes) log('dim', '· ' + n);
      for (const d of r.dropped) log('dim', '· ' + (d.why || d));
      if (!did.length && !failed.length && !notes.length && !r.dropped.length && !twin) log('dim', '· no action (she could not see Yasmine\'s inner state: the background mind is an older version)');
      log('her', '◇ ' + said); caption(said); speak(said);
      history.push({ you: utterance, say: said }); if (history.length > 12) history.shift();
      text.value = ''; if (steps.length && !failed.length && host.done) host.done();
    } catch (e) { setNote(''); log('bad', 'Jasmine failed: ' + (e.message || e)); }
    finally { busy = false; talk.disabled = send.disabled = false; }
  }

  // ---- listening: one question at a time (TALK), or all the time (OPEN MIC)
  function stopRec() { if (rec && listening) { try { rec.stop(); } catch { /* already stopped */ } } }
  function startRec() {
    if (!SR || listening || speaking) return;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    rec = new SR(); rec.lang = lang.value; rec.interimResults = !openMic; rec.continuous = openMic; rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      if (!openMic) { let t = '', fin = false; for (const r of e.results) { t += r[0].transcript; if (r.isFinal) fin = true; } text.value = t; if (fin) submit(t); return; }
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (!e.results[i].isFinal) continue;
        const t = e.results[i][0].transcript.trim(), now = Date.now(), n = CJK.test(t) ? t.length >= 2 : t.length >= 4;
        asked.splice(0, asked.length, ...asked.filter((a) => now - a < 60000));
        if (!n || busy || speaking || now - lastAsk < OPEN_GAP_MS || (lastSaid && lastSaid.includes(t))) continue;   // too short, she is busy or speaking, too soon, or it is her own voice heard again
        if (asked.length >= OPEN_PER_MIN) { setNote('Open microphone: six questions a minute at most; that one was not asked.'); continue; }
        asked.push(now); lastAsk = now; text.value = t; submit(t);
      }
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { setNote('The microphone is not allowed for this page.'); setOpen(false); } else if (e.error !== 'no-speech' && e.error !== 'aborted') setNote('Could not listen: ' + e.error); };
    rec.onend = () => { listening = false; talk.classList.toggle('on', openMic); talk.textContent = openMic ? 'MIC OPEN' : 'TALK'; if (openMic && !speaking) setTimeout(startRec, 400); };
    try { rec.start(); listening = true; talk.classList.add('on'); talk.textContent = openMic ? 'MIC OPEN' : 'LISTENING…'; if (!openMic) setNote(''); } catch (e) { setNote('Could not listen: ' + (e.message || e)); }
  }
  function toggleListen() {
    if (!SR) { setNote('This browser cannot listen; type instead.'); return; }
    if (openMic) { setOpen(false); return; }
    if (listening) { stopRec(); return; }
    startRec();
  }
  function setOpen(on) {
    if (on && !SR) { setNote('This browser cannot listen; type instead.'); if (openSw) openSw.checked = false; return; }
    openMic = on; if (openSw) openSw.checked = on; if (live) live.hidden = !on; document.body.classList.toggle('mic-open', on);
    if (on) { voice.unlock(); if (listening) { rec.onend = null; stopRec(); listening = false; } startRec(); setNote('Open microphone: she answers what she hears, at most six times a minute. Switch it off here.'); }
    else { stopRec(); talk.classList.remove('on'); talk.textContent = 'TALK'; }
  }

  talk.onclick = () => { voice.unlock(); toggleListen(); };   // a phone plays sound only from what a tap started
  send.onclick = () => { voice.unlock(); submit(text.value); };
  if (openSw) openSw.onchange = () => setOpen(openSw.checked);
  if (live) live.onclick = () => setOpen(false);
  text.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') submit(text.value); });   // typing here is not a shortcut for the page
  codeIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { host.setCode(codeIn.value.trim()); codeIn.value = ''; codeRow.hidden = true; setNote('Code kept on this device. Ask again.'); } });
  codeRow.hidden = Boolean(host.code());
  if (!SR) { talk.title = 'this browser cannot listen'; if (openSw) openSw.disabled = true; }
  // leaving the page: the microphone and her voice stop
  const stop = () => { try { setOpen(false); } catch { /* not open */ } try { voice.stop(); if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch { /* none */ } };
  return { submit, toggleListen, setOpen, stop };
}
