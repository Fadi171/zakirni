const $ = s => document.querySelector(s);
const app = $('#app');
const list = $('#list');
const editor = $('#editor');
const search = $('#search');

let notes = [];
let current = null;
let saveTimer = null;

document.execCommand('defaultParagraphSeparator', false, 'div');

function plain(html) {
  const marked = html.replace(/<(br|\/div|\/p|\/li|\/h\d)[^>]*>/gi, '$&\n');
  return new DOMParser().parseFromString(marked, 'text/html').body.textContent;
}

function isEmpty(note) {
  return !plain(note.html).trim() && !/<img/i.test(note.html);
}

function info(note) {
  const lines = plain(note.html).split('\n').map(s => s.trim()).filter(Boolean);
  return {
    title: lines[0] || (/<img/i.test(note.html) ? 'صورة' : 'ملاحظة جديدة'),
    preview: lines[1] || ''
  };
}

function when(t) {
  const d = new Date(t);
  const loc = 'ar-u-nu-latn';
  if (d.toDateString() === new Date().toDateString()) {
    return d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString(loc, { day: 'numeric', month: 'short' });
}

function render() {
  const q = search.value.trim().toLowerCase();
  const shown = notes
    .filter(n => !q || plain(n.html).toLowerCase().includes(q))
    .sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated));

  list.innerHTML = '';

  if (!shown.length) {
    const li = document.createElement('li');
    li.className = 'list-empty';
    if (q) li.textContent = 'ما لقيت شي'; else li.innerHTML = '<p class="intro">صوّر أي شي أو اكتب اللي تبي وأذكرك فيه.</p><p class="intro-row"><i class="dot sky"></i>الكاميرا السماوية تحوّل الصورة لكلام</p><p class="intro-row"><i class="dot"></i>الكاميرا السودا تخليها صورة</p><p class="intro-none">ما عندك ملاحظات للحين</p>';
    list.appendChild(li);
    return;
  }

  for (const n of shown) {
    const { title, preview } = info(n);
    const li = document.createElement('li');
    li.className = 'note-item' + (current && n.id === current.id ? ' active' : '') + (n.pinned ? ' pinned' : '');
    li.dataset.id = n.id;

    const t = document.createElement('div');
    t.className = 'ni-title';
    t.textContent = title;

    const sub = document.createElement('div');
    sub.className = 'ni-sub';
    const time = document.createElement('span');
    time.textContent = when(n.updated);
    const p = document.createElement('span');
    p.textContent = preview;
    sub.append(time, p);

    li.append(t, sub);
    list.appendChild(li);
  }
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (current && !isEmpty(current)) DB.put(current);
}

function caretToStart() {
  const r = document.createRange();
  r.setStart(editor.firstChild || editor, 0);
  r.collapse(true);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

function open(note) { $('#btnPin').classList.toggle('on', !!note.pinned);
  current = note;
  editor.innerHTML = note.html || '<div><br></div>';
  app.classList.remove('no-note');
  app.classList.add('show-note');
  render();
}

function close() {
  if (current) {
    if (isEmpty(current)) {
      const id = current.id;
      notes = notes.filter(n => n.id !== id);
      DB.del(id);
    } else {
      save();
    }
  }
  current = null;
  editor.innerHTML = '';
  app.classList.add('no-note');
  app.classList.remove('show-note');
  render();
}

function newNote() {
  close();
  const n = DB.make();
  notes.push(n);
  open(n);
  editor.focus();
  caretToStart();
}

function fixFirst() {
  const f = editor.firstChild;
  if (!f || f.nodeType !== 3) return;
  const sel = getSelection();
  const off = sel.anchorNode === f ? sel.anchorOffset : f.length;
  const div = document.createElement('div');
  editor.insertBefore(div, f);
  div.appendChild(f);
  sel.collapse(f, off);
}

editor.addEventListener('input', () => {
  if (!current) return;
  fixFirst();
  current.html = editor.innerHTML;
  current.updated = Date.now();
  clearTimeout(saveTimer);
  save();
  render();
});

$('#btnNew').addEventListener('click', newNote);
$('#btnBack').addEventListener('click', close);
search.addEventListener('input', render);

list.addEventListener('click', e => {
  const li = e.target.closest('.note-item');
  if (!li) return;
  const n = notes.find(x => x.id === li.dataset.id);
  if (!n) return;
  if (n !== current) close();
  open(n);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') save();
});
window.addEventListener('pagehide', save);

async function start() {
  app.classList.add('no-note');
  const all = await DB.all();
  notes = all.filter(n => !isEmpty(n));
  all.filter(isEmpty).forEach(n => DB.del(n.id));
  render();
}

start();


$('#btnPin').addEventListener('click', () => {
  if (!current) return;
  current.pinned = !current.pinned;
  $('#btnPin').classList.toggle('on', current.pinned);
  if (!isEmpty(current)) DB.put(current);
  render();
});

$('#btnDelete').addEventListener('click', () => {
  if (!current) return;
  if (!isEmpty(current) && !confirm('أكيد تبي تحذف الملاحظة؟')) return;
  const id = current.id;
  notes = notes.filter(n => n.id !== id);
  DB.del(id);
  current = null;
  close();
});


let lastRange = null;

document.addEventListener('selectionchange', () => {
  const sel = getSelection();
  if (sel.rangeCount && editor.contains(sel.anchorNode)) {
    lastRange = sel.getRangeAt(0).cloneRange();
  }
});

function restoreCaret() {
  editor.focus();
  if (lastRange && editor.contains(lastRange.startContainer)) {
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(lastRange);
  }
}

function caretEl() {
  const n = getSelection().anchorNode;
  return n && (n.nodeType === 1 ? n : n.parentElement);
}

$('#btnCheck').addEventListener('mousedown', e => e.preventDefault());

$('#btnCheck').addEventListener('click', () => {
  if (!current) return;
  restoreCaret();
  const before = caretEl();
  const wasList = before && before.closest('#editor ul');
  document.execCommand('insertUnorderedList');
  if (!wasList) {
    const el = caretEl();
    const ul = el && el.closest('#editor ul');
    if (ul) ul.classList.add('checklist');
  }
  editor.dispatchEvent(new Event('input'));
});

editor.addEventListener('click', e => {
  const li = e.target.closest('.checklist > li');
  if (!li) return;
  const r = li.getBoundingClientRect();
  if (e.clientX < r.right - 34) return;
  li.classList.toggle('done');
  const range = document.createRange();
  range.selectNodeContents(li);
  range.collapse(false);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  editor.dispatchEvent(new Event('input'));
});

editor.addEventListener('input', () => {
  editor.querySelectorAll('.checklist li.done').forEach(li => {
    if (!li.textContent.trim()) li.classList.remove('done');
  });
}, true);


const camera = $('#camera');
const camVideo = $('#camVideo');
const camMsg = $('#camMsg');
const fileCam = $('#fileCam');
let camStream = null;
let camMode = 'photo';

function openCamera(mode) {
  if (!current) return;
  camMode = mode;
  camera.classList.toggle('ocr', mode === 'ocr');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    fileCam.click();
    return;
  }
  camera.hidden = false;
  camMsg.hidden = true;
  navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1920 },
      height: { ideal: 1080 }
    },
    audio: false
  }).then(stream => {
    if (camera.hidden) {
      stream.getTracks().forEach(t => t.stop());
      return;
    }
    camStream = stream;
    camVideo.srcObject = stream;
    return camVideo.play();
  }).catch(() => {
    camMsg.hidden = false;
  });
}

function closeCamera() {
  camera.hidden = true;
  if (camStream) camStream.getTracks().forEach(t => t.stop());
  camStream = null;
  camVideo.srcObject = null;
}

function shrink(source, w, h, max) {
  const scale = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c;
}

function caretForInsert() {
  if (lastRange && editor.contains(lastRange.startContainer)) {
    restoreCaret();
    return;
  }
  editor.focus();
  const r = document.createRange();
  r.selectNodeContents(editor);
  r.collapse(false);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

function insertImage(canvas) {
  const small = shrink(canvas, canvas.width, canvas.height, 1280);
  const url = small.toDataURL('image/jpeg', 0.8);
  caretForInsert();
  document.execCommand('insertHTML', false, '<img src="' + url + '"><div><br></div>');
  editor.dispatchEvent(new Event('input'));
}

function gotPhoto(canvas) {
  if (camMode === 'ocr' && window.runOcr) runOcr(canvas);
  else insertImage(canvas);
}

function cropToGuide() {
  const vw = camVideo.videoWidth;
  const vh = camVideo.videoHeight;
  const vr = camVideo.getBoundingClientRect();
  const gr = $('#camGuide').getBoundingClientRect();
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const ox = vr.left + (vr.width - vw * scale) / 2;
  const oy = vr.top + (vr.height - vh * scale) / 2;
  const sx = Math.max(0, (gr.left - ox) / scale);
  const sy = Math.max(0, (gr.top - oy) / scale);
  const sw = Math.min(vw - sx, gr.width / scale);
  const sh = Math.min(vh - sy, gr.height / scale);
  const k = Math.min(2, 2000 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k);
  c.height = Math.round(sh * k);
  c.getContext('2d').drawImage(camVideo, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

$('#camShot').addEventListener('click', () => {
  if (!camVideo.videoWidth) return;
  const shot = camMode === 'ocr'
    ? cropToGuide()
    : shrink(camVideo, camVideo.videoWidth, camVideo.videoHeight, 2000);
  closeCamera();
  gotPhoto(shot);
});

$('#camClose').addEventListener('click', closeCamera);
$('#camFallback').addEventListener('click', () => fileCam.click());

fileCam.addEventListener('change', () => {
  const f = fileCam.files[0];
  fileCam.value = '';
  if (!f) return;
  closeCamera();
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => {
    const full = shrink(img, img.naturalWidth, img.naturalHeight, 2000);
    URL.revokeObjectURL(url);
    gotPhoto(full);
  };
  img.src = url;
});

$('#btnCam').addEventListener('mousedown', e => e.preventDefault());
$('#btnCam').addEventListener('click', () => openCamera('photo'));


const btnSpeak = $('#btnSpeak');
let speaking = false;

function stopSpeak() {
  speaking = false;
  btnSpeak.classList.remove('on');
  if (window.speechSynthesis) speechSynthesis.cancel();
}

function pickVoice(lang) {
  const voices = speechSynthesis.getVoices();
  return voices.find(v => v.lang.replace('_', '-').startsWith(lang)) || null;
}

function speakNote() {
  if (!window.speechSynthesis) {
    alert('جهازك ما يدعم القراءة بصوت');
    return;
  }
  if (speaking) {
    stopSpeak();
    return;
  }
  const lines = plain(editor.innerHTML)
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);
  if (!lines.length) return;
  speechSynthesis.cancel();
  speaking = true;
  btnSpeak.classList.add('on');
  lines.forEach((line, i) => {
    const u = new SpeechSynthesisUtterance(line);
    const ar = /[\u0600-\u06FF]/.test(line);
    u.lang = ar ? 'ar-SA' : 'en-US';
    const v = pickVoice(ar ? 'ar' : 'en');
    if (v) u.voice = v;
    u.rate = 0.9;
    if (i === lines.length - 1) {
      u.onend = () => { speaking = false; btnSpeak.classList.remove('on'); };
    }
    speechSynthesis.speak(u);
  });
}

btnSpeak.addEventListener('mousedown', e => e.preventDefault());
btnSpeak.addEventListener('click', speakNote);
$('#btnBack').addEventListener('click', stopSpeak);
list.addEventListener('click', stopSpeak);
