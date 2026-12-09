const alarmSheet = $('#alarmSheet');
const alarmAt = $('#alarmAt');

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
  const d = new Date(r.at);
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

function quickTime(q) {
  const d = new Date();
  if (q === '1m') return Date.now() + 60 * 1000;
  if (q === '10m') return Date.now() + 10 * 60 * 1000;
  if (q === '60m') return Date.now() + 60 * 60 * 1000;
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
};

render();
