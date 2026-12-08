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
    li.textContent = q ? 'ما لقيت شي' : 'ما عندك ملاحظات للحين';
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
