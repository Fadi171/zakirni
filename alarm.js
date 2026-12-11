const alarmSheet = $('#alarmSheet');
const alarmAt = $('#alarmAt');
let alarmTimer = null;

function persist(note) {
  if (note && !isEmpty(note)) DB.put(note);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function toInput(ms) {
  const d = new Date(ms);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function alarmLabel(r) {
  const d = new Date(r.snooze || r.at);
  const loc = 'ar-u-nu-latn';
  const time = d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
  if (r.repeat === 'daily') return 'كل يوم ' + time;
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return 'اليوم ' + time;
  if (d.toDateString() === tomorrow.toDateString()) return 'بكرة ' + time;
  return d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }) + ' ' + time;
}

function onMinute(ms) {
  return Math.round(ms / 60000) * 60000;
}

function quickTime(q) {
  const d = new Date();
  if (q === '1m') return onMinute(Date.now() + 60 * 1000);
  if (q === '10m') return onMinute(Date.now() + 10 * 60 * 1000);
  if (q === '60m') return onMinute(Date.now() + 60 * 60 * 1000);
  if (q === 'tonight') {
    d.setHours(21, 0, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}

function radioValue(name) {
  const el = document.querySelector('input[name="' + name + '"]:checked');
  return el ? el.value : null;
}

function setRadio(name, value) {
  const el = document.querySelector('input[name="' + name + '"][value="' + value + '"]');
  if (el) el.checked = true;
}

function syncAlarmBtn() {
  $('#btnAlarm').classList.toggle('on', !!(current && current.reminder));
}

function openAlarmSheet() {
  if (!current) return;
  const r = current.reminder;
  alarmAt.value = toInput(r ? (r.snooze || r.at) : quickTime('60m'));
  setRadio('repeat', r ? r.repeat : 'once');
  setRadio('sound', r ? r.sound : 'bell');
  $('#alarmOff').hidden = !r;
  alarmSheet.hidden = false;
}

function closeAlarmSheet() {
  alarmSheet.hidden = true;
}

function saveAlarm(at) {
  if (!current || !at || isNaN(at)) return;
  current.reminder = {
    at,
    repeat: radioValue('repeat') || 'once',
    sound: radioValue('sound') || 'bell'
  };
  persist(current);
  syncAlarmBtn();
  render();
  closeAlarmSheet();
}

$('#btnAlarm').addEventListener('click', openAlarmSheet);
$('#alarmCancel').addEventListener('click', closeAlarmSheet);

$('#alarmSave').addEventListener('click', () => {
  saveAlarm(new Date(alarmAt.value).getTime());
});

$('#alarmOff').addEventListener('click', () => {
  if (!current) return;
  current.reminder = null;
  persist(current);
  syncAlarmBtn();
  render();
  closeAlarmSheet();
});

document.querySelectorAll('[data-q]').forEach(btn => {
  btn.addEventListener('click', () => saveAlarm(quickTime(btn.dataset.q)));
});

alarmSheet.addEventListener('click', e => {
  if (e.target === alarmSheet) closeAlarmSheet();
});

const baseOpen = open;
open = function (note) {
  baseOpen(note);
  syncAlarmBtn();
};

const baseRender = render;
render = function () {
  baseRender();
  list.querySelectorAll('.note-item').forEach(li => {
    const n = notes.find(x => x.id === li.dataset.id);
    if (!n || !n.reminder) return;
    const tag = document.createElement('div');
    tag.className = 'ni-alarm';
    tag.textContent = alarmLabel(n.reminder);
    li.appendChild(tag);
  });
  scheduleAlarm();
};

render();

const SOUNDS = {
  bell: { every: 1.6, play: (c, t) => {
    tone(c, 880, t, 1.2, 'sine', 0.5, 0.01);
    tone(c, 1760, t, 0.8, 'sine', 0.2, 0.01);
    tone(c, 2640, t, 0.5, 'sine', 0.1, 0.01);
    tone(c, 880, t + 0.4, 1.2, 'sine', 0.4, 0.01);
  } },
  beep: { every: 0.8, play: (c, t) => {
    tone(c, 1000, t, 0.12, 'square', 0.25, 0.005);
    tone(c, 1000, t + 0.2, 0.12, 'square', 0.25, 0.005);
  } },
  soft: { every: 2.2, play: (c, t) => {
    tone(c, 523.25, t, 1.2, 'sine', 0.3, 0.15);
    tone(c, 659.25, t + 0.35, 1.2, 'sine', 0.3, 0.15);
    tone(c, 783.99, t + 0.7, 1.4, 'sine', 0.3, 0.15);
  } }
};

let actx = null;
let ringLoop = null;
let ringing = null;

function audio() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    actx = new AC();
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}

function tone(c, freq, start, dur, type, vol, attack) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(start);
  o.stop(start + dur + 0.05);
}

function playOnce(name) {
  const c = audio();
  const s = SOUNDS[name] || SOUNDS.bell;
  if (c) s.play(c, c.currentTime + 0.05);
}

function startSound(name) {
  stopSound();
  const s = SOUNDS[name] || SOUNDS.bell;
  playOnce(name);
  ringLoop = setInterval(() => playOnce(name), s.every * 1000);
  if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]);
}

function stopSound() {
  clearInterval(ringLoop);
  ringLoop = null;
  if (navigator.vibrate) navigator.vibrate(0);
}

document.addEventListener('pointerdown', audio);

document.querySelectorAll('input[name="sound"]').forEach(el => {
  el.addEventListener('change', () => playOnce(el.value));
});

function dueAt(r) {
  return r.snooze || r.at;
}

function showRing(n) {
  ringing = n;
  const late = Date.now() - dueAt(n.reminder) > 2 * 60 * 1000;
  const { title, preview } = info(n);
  $('#ringTitle').textContent = title;
  $('#ringBody').textContent = preview;
  $('#ringLate').hidden = !late;
  $('#ringTime').textContent = new Date(dueAt(n.reminder))
    .toLocaleTimeString('ar-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
  $('#ring').hidden = false;
  if (!late) startSound(n.reminder.sound);
}

function finishRing() {
  stopSound();
  $('#ring').hidden = true;
  const n = ringing;
  ringing = null;
  if (n) {
    persist(n);
    if (current === n) syncAlarmBtn();
    render();
  }
  setTimeout(checkAlarms, 300);
}

function checkAlarms() {
  if (ringing || document.visibilityState !== 'visible') return;
  const now = Date.now();
  const due = notes
    .filter(n => n.reminder && dueAt(n.reminder) <= now)
    .sort((a, b) => dueAt(a.reminder) - dueAt(b.reminder))[0];
  if (due) showRing(due);
}

$('#ringStop').addEventListener('click', () => {
  const n = ringing;
  if (!n) return;
  const r = n.reminder;
  delete r.snooze;
  if (r.repeat === 'daily') {
    while (r.at <= Date.now()) r.at += 24 * 60 * 60 * 1000;
  } else {
    n.reminder = null;
  }
  finishRing();
});

$('#ringSnooze').addEventListener('click', () => {
  const n = ringing;
  if (!n) return;
  n.reminder.snooze = Date.now() + 5 * 60 * 1000;
  finishRing();
});

function scheduleAlarm() {
  clearTimeout(alarmTimer);
  const next = notes
    .filter(n => n.reminder)
    .map(n => dueAt(n.reminder))
    .sort((a, b) => a - b)[0];
  if (!next) return;
  const wait = Math.min(Math.max(0, next - Date.now()), 2147483647);
  alarmTimer = setTimeout(checkAlarms, wait + 50);
}

setInterval(checkAlarms, 1000);
document.addEventListener('visibilitychange', checkAlarms);
window.addEventListener('focus', checkAlarms);
window.addEventListener('pageshow', checkAlarms);
setTimeout(checkAlarms, 800);


const APP_VERSION = '1.0';

function openAlarmsSheet() {
  const ul = $('#alarmsList');
  ul.innerHTML = '';
  const items = notes
    .filter(n => n.reminder)
    .sort((a, b) => dueAt(a.reminder) - dueAt(b.reminder));
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'list-empty';
    li.textContent = 'ما عندك منبهات';
    ul.appendChild(li);
  }
  for (const n of items) {
    const li = document.createElement('li');
    li.className = 'alarm-row';
    const t = document.createElement('div');
    t.className = 'ni-title';
    t.textContent = info(n).title;
    const tag = document.createElement('div');
    tag.className = 'ni-alarm';
    tag.textContent = alarmLabel(n.reminder);
    li.append(t, tag);
    li.addEventListener('click', () => {
      $('#alarmsSheet').hidden = true;
      if (n !== current) close();
      open(n);
    });
    ul.appendChild(li);
  }
  $('#appVersion').textContent = 'ذكرني · النسخة ' + APP_VERSION;
  $('#alarmsSheet').hidden = false;
}

$('#btnAlarms').addEventListener('click', openAlarmsSheet);
$('#alarmsClose').addEventListener('click', () => { $('#alarmsSheet').hidden = true; });
$('#alarmsSheet').addEventListener('click', e => {
  if (e.target.id === 'alarmsSheet') e.target.hidden = true;
});


if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}


const OUT_KEY = 'zakirni-out';
const READY_KEY = 'zakirni-clock-ready';

function hhmm(ms) {
  const d = new Date(ms);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function runShortcut(at) {
  location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent('ذكرني') +
    '&input=text&text=' + encodeURIComponent(hhmm(at));
}

function addToCalendar(note, r) {
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
    alert('حدّث الصفحة مرة وحدة وبعدها جرّب');
    return;
  }
  const { title, preview } = info(note);
  const q = new URLSearchParams({ t: title, s: r.at, d: preview, r: r.repeat });
  location.href = 'event.ics?' + q.toString();
}

function handOff(note) {
  const r = note.reminder;
  if (!r || !r.out || r.out === 'none') return;
  const far = r.at - Date.now() > 24 * 60 * 60 * 1000;
  if (r.out === 'clock' && r.repeat !== 'daily' && !far) runShortcut(r.at);
  else addToCalendar(note, r);
}

const baseSaveAlarm = saveAlarm;
saveAlarm = function (at) {
  baseSaveAlarm(at);
  if (!current || !current.reminder || current.reminder.at !== at) return;
  const out = radioValue('out') || 'none';
  current.reminder.out = out;
  localStorage.setItem(OUT_KEY, out);
  persist(current);
  handOff(current);
};

$('#btnAlarm').addEventListener('click', () => {
  const r = current && current.reminder;
  setRadio('out', (r && r.out) || localStorage.getItem(OUT_KEY) || 'none');
});

document.querySelectorAll('input[name="out"]').forEach(el => {
  el.addEventListener('change', () => {
    if (el.value === 'clock' && el.checked && !localStorage.getItem(READY_KEY)) {
      $('#outSheet').hidden = false;
    }
  });
});

$('#outTest').addEventListener('click', () => runShortcut(Date.now() + 2 * 60 * 1000));

$('#outDone').addEventListener('click', () => {
  localStorage.setItem(READY_KEY, '1');
  $('#outSheet').hidden = true;
});

$('#outSheet').addEventListener('click', e => {
  if (e.target.id === 'outSheet') e.target.hidden = true;
});
