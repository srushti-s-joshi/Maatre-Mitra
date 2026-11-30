// Maatre Mitra: Kannada voice medicine helper.
// It only repeats saved, confirmed instructions. It never gives medical advice.

const $ = (s) => document.querySelector(s);
const KEY = 'mm_meds';

// Every message is Kannada + English together, joined by SEP.
const SEP = '\u0001';
const tr = (kn, en) => kn + SEP + en;
const disp = (t, j) => t.split(SEP).join(j || '\n');
let listenLang = 'kn-IN';

const KN = {
  again: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.',
  noise: 'ಧ್ವನಿ ಕೇಳಿಸಲಿಲ್ಲ. ಶಾಂತ ಸ್ಥಳದಲ್ಲಿ ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.',
  mic: 'ಮೈಕ್ರೋಫೋನ್ ಅನುಮತಿ ಬೇಕು. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಅನುಮತಿ ನೀಡಿ.',
  unsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಇಲ್ಲ. Chrome ಬಳಸಿ.',
  empty: 'ಇನ್ನೂ ಯಾವುದೇ ಮಾತ್ರೆ ಉಳಿಸಿಲ್ಲ. ಮಾತ್ರೆ ಸೇರಿಸಲು ಕುಟುಂಬದವರಿಗೆ ಹೇಳಿ.',
  allDone: 'ಇಂದಿನ ಎಲ್ಲ ಮಾತ್ರೆಗಳು ಮುಗಿದಿವೆ.',
  before: 'ಊಟಕ್ಕೆ ಮೊದಲು',
  after: 'ಊಟದ ನಂತರ',
};
const EN = {
  again: 'I did not understand. Please say it again.',
  noise: 'I could not hear you. Please try again in a quieter place.',
  mic: 'Microphone permission is needed. Allow it in the browser.',
  unsupported: 'This browser has no speech recognition. Use Chrome.',
  empty: 'No medicines saved yet. Ask a family member to add them.',
  allDone: "All of today's medicines are done.",
  before: 'before food',
  after: 'after food',
};
const L = new Proxy({}, { get: (_, k) => tr(KN[k], EN[k]) });

// Words we listen for (Kannada script, romanised Kannada, English).
const WORDS = {
  taken: ['ತಗೊಂಡೆ', 'ತಗೊಂಡೆನು', 'ತೆಗೆದುಕೊಂಡೆ', 'ತೆಗೆದುಕೊಂಡೆನು', 'tagonde', 'taken', 'took'],
  due: ['ಯಾವ', 'ಮಾತ್ರೆ', 'ಔಷಧ', 'ತಗೋ', 'ತೆಗೆದುಕೊಳ್ಳ', 'yava', 'maatre', 'matre', 'tagobeku', 'tablet', 'medicine', 'which'],
  yes: ['ಹೌದು', 'ಹೌದ', 'houdu', 'haudu', 'yes'],
  no: ['ಇಲ್ಲ', 'illa', 'no'],
  before: ['ಮೊದಲು', 'ಮುಂಚೆ', 'munche', 'modalu', 'before'],
  after: ['ನಂತರ', 'ಆಮೇಲೆ', 'nantara', 'after'],
  evening: ['ಸಂಜೆ', 'ರಾತ್ರಿ', 'ಮಧ್ಯಾಹ್ನ', 'pm', 'night', 'evening', 'afternoon'],
};

// ---------- Storage ----------
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(meds)); } catch (e) { /* storage blocked */ }
}
let meds = load();
let fails = 0;
let pending = null;

// ---------- Time helpers ----------
function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}
function dayStart() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const toMin = (t) => { const p = t.split(':').map(Number); return p[0] * 60 + p[1]; };
const pad = (n) => String(n).padStart(2, '0');
const fmt = (min) => pad(Math.floor(min / 60) % 24) + ':' + pad(min % 60);
const isActive = (m) => (dayStart() - m.start) / 864e5 < m.days;
const isTaken = (m) => !!m.taken[todayKey()];
const byTime = (a, b) => toMin(a.time) - toMin(b.time);
const foodText = (m, l) => { const K = l === 'en' ? EN : KN; return m.food === 'before' ? K.before : K.after; };
const describe = (m, l) => m.name + ', ' + m.dose + ', ' + foodText(m, l);

function has(text, list) {
  const t = text.toLowerCase();
  return list.some((w) => t.includes(w));
}

// Turns "8:30", "8 30" or "ರಾತ್ರಿ 9" into "HH:MM". Returns null if no number is found.
function parseTime(text) {
  const m = text.match(/(\d{1,2})\s*[:.\s]?\s*(\d{2})?/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (has(text, WORDS.evening) && h < 12) h += 12;
  if (h > 23 || min > 59) return null;
  return pad(h) + ':' + pad(min);
}

// ---------- Speech ----------
let knVoice = null;
let enVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) { $('#voiceWarn').hidden = false; return; }
  const vs = speechSynthesis.getVoices();
  knVoice = vs.find((v) => v.lang.toLowerCase().startsWith('kn')) || null;
  enVoice = vs.find((v) => v.lang.toLowerCase() === 'en-in') || vs.find((v) => v.lang.toLowerCase().startsWith('en')) || null;
  $('#voiceWarn').hidden = !!knVoice;
}
if ('speechSynthesis' in window) {
  speechSynthesis.onvoiceschanged = pickVoice;
}
pickVoice();

// Speaks the Kannada part, then the English part, each in its own voice.
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  text.split(SEP).forEach((part, i) => {
    if (i === 0 && !knVoice) return;
    const u = new SpeechSynthesisUtterance(part);
    u.lang = i === 0 ? 'kn-IN' : 'en-IN';
    const v = i === 0 ? knVoice : enVoice;
    if (v) u.voice = v;
    u.rate = 0.85;
    speechSynthesis.speak(u);
  });
}
function say(text) {
  $('#answer').textContent = disp(text);
  speak(text);
}

// Listens once. Calls onText(best, allAlternatives) or onFail(errorCode).
function listen(onText, onFail) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { onFail('unsupported'); return; }
  const r = new SR();
  r.lang = listenLang;
  r.interimResults = false;
  r.maxAlternatives = 3;
  let finished = false;
  r.onresult = (e) => {
    finished = true;
    const alts = Array.from(e.results[0]).map((a) => a.transcript);
    onText(alts[0], alts.join(' '));
  };
  r.onerror = (e) => { if (!finished) { finished = true; onFail(e.error); } };
  r.onend = () => { if (!finished) { finished = true; onFail('no-speech'); } };
  try { r.start(); } catch (e) { onFail('busy'); }
}

// ---------- Patient flow ----------
function setListening(on) {
  $('#mic').classList.toggle('listening', on);
  $('#micText').textContent = disp(on ? tr('ಕೇಳುತ್ತಿದ್ದೇನೆ…', 'Listening…') : tr('ಮಾತನಾಡಿ', 'Speak'));
}

function failVoice(err) {
  fails++;
  listenLang = listenLang === 'kn-IN' ? 'en-IN' : 'kn-IN'; // retry in the other language
  let msg = L.again;
  if (err === 'no-speech' || err === 'audio-capture') msg = L.noise;
  if (err === 'not-allowed') msg = L.mic;
  if (err === 'unsupported') msg = L.unsupported;
  say(msg);
  if (fails >= 2) $('#fallback').hidden = false;
}

function answerDue() {
  if (!meds.length) return say(L.empty);
  const n = nowMin();
  const open = meds.filter((m) => isActive(m) && !isTaken(m)).sort(byTime);
  const due = open.filter((m) => toMin(m.time) <= n + 30)[0];
  if (due) return say(tr('ಈಗ ತೆಗೆದುಕೊಳ್ಳಬೇಕಾದ ಮಾತ್ರೆ: ' + describe(due, 'kn') + '.', 'Take this medicine now: ' + describe(due, 'en') + '.'));
  const next = open[0];
  if (next) return say(tr('ಈಗ ಯಾವುದೇ ಮಾತ್ರೆ ಇಲ್ಲ. ಮುಂದಿನ ಮಾತ್ರೆ ' + next.time + ' ಕ್ಕೆ: ' + next.name + '.', 'Nothing is due now. Next medicine at ' + next.time + ': ' + next.name + '.'));
  say(L.allDone);
}

function markTaken() {
  if (!meds.length) return say(L.empty);
  const n = nowMin();
  const active = meds.filter(isActive).sort(byTime);
  const due = active.filter((m) => !isTaken(m) && toMin(m.time) <= n + 30)[0];
  if (due) {
    due.taken[todayKey()] = fmt(n);
    save();
    renderList();
    return say(tr(due.name + ' ತೆಗೆದುಕೊಂಡಿದ್ದೀರಿ ಎಂದು ಗುರುತಿಸಿದ್ದೇನೆ. ಸಮಯ ' + fmt(n) + '.', due.name + ' marked as taken at ' + fmt(n) + '.'));
  }
  const last = active.filter((m) => isTaken(m) && toMin(m.time) <= n + 30).pop();
  if (last) return say(tr('ಎಚ್ಚರಿಕೆ: ' + last.name + ' ಈಗಾಗಲೇ ' + last.taken[todayKey()] + ' ಕ್ಕೆ ತೆಗೆದುಕೊಂಡಿದ್ದೀರಿ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.', 'Warning: ' + last.name + ' is already marked taken at ' + last.taken[todayKey()] + '.'));
  say(tr('ಈಗ ಗುರುತಿಸಲು ಯಾವುದೇ ಮಾತ್ರೆ ಇಲ್ಲ.', 'There is no medicine to mark now.'));
}

function handleSpeech(best, all) {
  $('#heard').textContent = '“' + best + '”';
  if (has(all, WORDS.taken)) { fails = 0; listenLang = 'kn-IN'; return markTaken(); }
  if (has(all, WORDS.due)) { fails = 0; listenLang = 'kn-IN'; $('#fallback').hidden = true; return answerDue(); }
  failVoice('nomatch');
}

$('#mic').onclick = () => {
  setListening(true);
  listen(
    (best, all) => { setListening(false); handleSpeech(best, all); },
    (err) => { setListening(false); failVoice(err); }
  );
};
$('#btnDue').onclick = answerDue;
$('#btnTaken').onclick = markTaken;

// ---------- Add medicine (helper flow) ----------
function fillField(field, best, all) {
  if (field === 'time') {
    const t = parseTime(all);
    if (!t) return say(L.again);
    $('#time').value = t;
  } else if (field === 'food') {
    if (has(all, WORDS.before)) $('#food').value = 'before';
    else if (has(all, WORDS.after)) $('#food').value = 'after';
    else return say(L.again);
  } else if (field === 'days') {
    const d = all.match(/\d+/);
    if (!d) return say(L.again);
    $('#days').value = d[0];
  } else {
    $('#' + field).value = best;
  }
}
document.querySelectorAll('[data-mic]').forEach((b) => {
  b.onclick = () => listen(
    (best, all) => fillField(b.dataset.mic, best, all),
    () => say(L.again)
  );
});

$('#btnSave').onclick = () => {
  const name = $('#name').value.trim();
  const time = $('#time').value;
  if (!name || !time) return say(tr('ಹೆಸರು ಮತ್ತು ಸಮಯ ಬೇಕು.', 'Name and time are needed.'));
  pending = {
    id: Date.now(),
    name: name,
    dose: $('#dose').value.trim() || '1',
    time: time,
    food: $('#food').value,
    days: Math.max(1, Number($('#days').value) || 1),
    start: dayStart(),
    taken: {},
  };
  const text = tr(describe(pending, 'kn') + ' ' + pending.time + ' ಕ್ಕೆ, ' + pending.days + ' ದಿನ. ಸರಿಯೇ?', describe(pending, 'en') + ' at ' + pending.time + ', for ' + pending.days + ' days. Is this correct?');
  $('#confirmText').textContent = disp(text);
  $('#confirm').hidden = false;
  speak(text);
};

function commit() {
  meds.push(pending);
  save();
  pending = null;
  $('#confirm').hidden = true;
  ['name', 'dose', 'time'].forEach((id) => { $('#' + id).value = ''; });
  renderList();
  show('today');
  speak(tr('ಉಳಿಸಲಾಗಿದೆ.', 'Saved.'));
}
function cancelConfirm() {
  pending = null;
  $('#confirm').hidden = true;
}
$('#btnYes').onclick = commit;
$('#btnNo').onclick = cancelConfirm;
$('#btnConfirmMic').onclick = () => listen(
  (best, all) => {
    if (has(all, WORDS.yes)) commit();
    else if (has(all, WORDS.no)) cancelConfirm();
    else speak(L.again);
  },
  () => speak(L.again)
);

// ---------- Prescription photos ----------
// The photo is saved on the device. Text read from it (OCR) is only a suggestion:
// the helper taps a line to use it, then still checks and confirms before saving.
const RXKEY = 'mm_rx';
let rxs = [];
try { rxs = JSON.parse(localStorage.getItem(RXKEY)) || []; } catch (e) { rxs = []; }
function saveRx() {
  try { localStorage.setItem(RXKEY, JSON.stringify(rxs)); return true; } catch (e) { return false; }
}
function shrink(file, cb) {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const s = Math.min(1, 1000 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * s);
    cv.height = Math.round(img.height * s);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    cb(cv.toDataURL('image/jpeg', 0.7), cv);
  };
  img.src = url;
}
function showLines(text) {
  const box = $('#ocrLines');
  box.textContent = '';
  text.split('\n').map((l) => l.trim()).filter((l) => l.length >= 3).slice(0, 14).forEach((line) => {
    const b = document.createElement('button');
    b.textContent = line;
    b.onclick = () => { $('#name').value = line.replace(/[^\p{L}\p{N} .\-]/gu, '').trim(); $('#name').scrollIntoView(); };
    box.appendChild(b);
  });
}
function renderRx() {
  const ul = $('#rxList');
  ul.textContent = '';
  rxs.forEach((r) => {
    const li = document.createElement('li');
    const im = document.createElement('img');
    im.src = r.img;
    im.alt = 'Prescription ' + r.ts;
    const use = document.createElement('button');
    use.textContent = disp(tr('ಸಾಲುಗಳನ್ನು ತೋರಿಸಿ', 'Show text lines'), ' / ');
    use.onclick = () => showLines(r.text);
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = disp(tr('ತೆಗೆಯಿರಿ', 'Remove'), ' / ');
    del.onclick = () => { rxs = rxs.filter((x) => x.id !== r.id); saveRx(); renderRx(); };
    li.append(im, document.createTextNode(r.ts + ' '), use, del);
    ul.appendChild(li);
  });
}
$('#rx').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const status = (kn, en) => { $('#ocrStatus').textContent = disp(tr(kn, en)); };
  status('ಪ್ರಿಸ್ಕ್ರಿಪ್ಶನ್ ಓದುತ್ತಿದ್ದೇನೆ…', 'Reading the prescription…');
  shrink(file, (data, canvas) => {
    const finish = (text) => {
      rxs.push({ id: Date.now(), ts: new Date().toLocaleString(), img: data, text: text });
      if (!saveRx()) {
        rxs.pop();
        return status('ಸ್ಥಳ ತುಂಬಿದೆ. ಹಳೆಯ ಫೋಟೋ ತೆಗೆಯಿರಿ.', 'Storage is full. Remove an old photo.');
      }
      renderRx();
      showLines(text);
      status('ಫೋಟೋ ಉಳಿಸಲಾಗಿದೆ. ಸಾಲನ್ನು ಒತ್ತಿ ಹೆಸರಾಗಿ ಬಳಸಿ, ನಂತರ ಫೋಟೋದೊಂದಿಗೆ ಪರಿಶೀಲಿಸಿ.', 'Photo saved. Tap a line to use it as the name, then check it against the photo.');
    };
    if (!window.Tesseract) return finish('');
    Tesseract.recognize(canvas, 'eng').then((r) => finish(r.data.text || '')).catch(() => finish(''));
  });
};

// ---------- Today list ----------
function renderList() {
  const ul = $('#list');
  ul.textContent = '';
  const items = meds.filter(isActive).sort(byTime);
  if (!items.length) {
    const li = document.createElement('li');
    li.textContent = disp(L.empty);
    ul.appendChild(li);
    return;
  }
  items.forEach((m) => {
    const li = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = m.time + '  ' + m.name;
    const meta = document.createElement('div');
    meta.className = 'meta';
    const when = isTaken(m) ? tr('✓ ' + m.taken[todayKey()] + ' ಕ್ಕೆ ತೆಗೆದುಕೊಂಡಿದ್ದೀರಿ', '✓ Taken at ' + m.taken[todayKey()]) : tr('ಬಾಕಿ ಇದೆ', 'Pending');
    meta.textContent = m.dose + ' · ' + foodText(m, 'kn') + ' / ' + foodText(m, 'en') + ' · ' + disp(when, ' / ');
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = disp(tr('ತೆಗೆಯಿರಿ', 'Remove'), ' / ');
    del.onclick = () => {
      meds = meds.filter((x) => x.id !== m.id);
      save();
      renderList();
    };
    li.className = isTaken(m) ? 'done' : '';
    li.append(title, meta, del);
    ul.appendChild(li);
  });
}

// Two clearly fictional medicines for the demo: one due now, one later today.
$('#btnSample').onclick = () => {
  if (meds.some((m) => m.name.startsWith('ಮಾದರಿ'))) return;
  const n = nowMin();
  const base = { dose: '1 ಮಾತ್ರೆ', days: 5, start: dayStart(), taken: {} };
  meds.push(Object.assign({}, base, { id: Date.now(), name: 'ಮಾದರಿ ಮಾತ್ರೆ ಎ', time: fmt(n), food: 'after' }));
  meds.push(Object.assign({}, base, { id: Date.now() + 1, name: 'ಮಾದರಿ ಮಾತ್ರೆ ಬಿ', time: fmt((n + 240) % 1440), food: 'before' }));
  save();
  renderList();
};

// ---------- Reminders (work while the app is open) ----------
const reminded = new Set();
setInterval(() => {
  const n = nowMin();
  meds.forEach((m) => {
    const k = m.id + todayKey() + m.time;
    if (isActive(m) && !isTaken(m) && toMin(m.time) === n && !reminded.has(k)) {
      reminded.add(k);
      const text = tr(describe(m, 'kn') + ' ತೆಗೆದುಕೊಳ್ಳುವ ಸಮಯ.', describe(m, 'en') + ': time to take it.');
      $('#banner').textContent = disp(text);
      $('#banner').hidden = false;
      speak(text);
    }
  });
}, 15000);

// ---------- Navigation ----------
function show(view) {
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== view; });
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  if (view === 'home') $('#banner').hidden = true;
}
document.querySelectorAll('nav button').forEach((b) => { b.onclick = () => show(b.dataset.view); });

renderList();
renderRx();

// ---------- Show Kannada and English together ----------
function applyLang() {
  document.querySelectorAll('[data-en]').forEach((el) => {
    if (!el.dataset.kn) el.dataset.kn = el.textContent;
    el.textContent = el.tagName === 'OPTION' ? el.dataset.kn + ' / ' + el.dataset.en : el.dataset.kn + '\n' + el.dataset.en;
  });
}
applyLang();
