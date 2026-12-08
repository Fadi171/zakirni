const ocrBox = $('#ocrBox');
const ocrText = $('#ocrText');
const ocrFill = $('#ocrFill');
const ocrBtns = $('#ocrBtns');
let ocrWorker = null;
let ocrReject = null;
let ocrLast = null;
let ocrStep = 0;

function ocrShow(msg, progress, failed) {
  ocrBox.hidden = false;
  ocrText.textContent = msg;
  ocrFill.style.width = Math.round(progress * 100) + '%';
  ocrBtns.hidden = !failed;
}

function ocrGuard(promise, ms) {
  return new Promise((resolve, reject) => {
    ocrReject = reject;
    const t = setTimeout(() => reject(new Error('القراءة تأخرت وايد وما ردت')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

async function getOcrWorker() {
  if (ocrWorker) return ocrWorker;
  const base = new URL('tesseract/', location.href).href;
  ocrWorker = await ocrGuard(Tesseract.createWorker(['ara', 'eng'], 1, {
    workerPath: base + 'worker.min.js',
    corePath: base + 'core',
    langPath: base + 'lang',
    workerBlobURL: false,
    errorHandler: e => { if (ocrReject) ocrReject(e); },
    logger: m => {
      if (m.status === 'recognizing text') {
        ocrShow('أقرا الكلام... (' + ocrStep + ' من 2)', ((ocrStep - 1) + m.progress) / 2, false);
      } else if (typeof m.progress === 'number' && ocrStep === 0) {
        ocrShow('أجهّز القراءة... أول مرة تاخذ وقت', m.progress * 0.3, false);
      }
    }
  }), 120000);
  return ocrWorker;
}

function ocrGray(canvas) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Uint8ClampedArray(w * h);
  let sum = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    sum += g[j];
  }
  if (sum / g.length < 110) {
    for (let j = 0; j < g.length; j++) g[j] = 255 - g[j];
  }
  return { g, w, h };
}

function ocrCanvas(w, h, fill) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  fill(img.data);
  ctx.putImageData(img, 0, 0);
  return c;
}

function ocrGrayCanvas({ g, w, h }) {
  return ocrCanvas(w, h, out => {
    for (let j = 0, i = 0; j < g.length; j++, i += 4) {
      out[i] = out[i + 1] = out[i + 2] = g[j];
      out[i + 3] = 255;
    }
  });
}

function ocrBinaryCanvas({ g, w, h }) {
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 1; y <= h; y++) {
    let row = 0;
    for (let x = 1; x <= w; x++) {
      row += g[(y - 1) * w + (x - 1)];
      integral[y * (w + 1) + x] = integral[(y - 1) * (w + 1) + x] + row;
    }
  }
  const s = Math.max(16, Math.round(Math.max(w, h) / 16));
  const half = s >> 1;
  return ocrCanvas(w, h, out => {
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - half), y2 = Math.min(h, y + half + 1);
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - half), x2 = Math.min(w, x + half + 1);
        const count = (x2 - x1) * (y2 - y1);
        const total = integral[y2 * (w + 1) + x2] - integral[y1 * (w + 1) + x2]
          - integral[y2 * (w + 1) + x1] + integral[y1 * (w + 1) + x1];
        const v = g[y * w + x] * count < total * 0.85 ? 0 : 255;
        const i = (y * w + x) * 4;
        out[i] = out[i + 1] = out[i + 2] = v;
        out[i + 3] = 255;
      }
    }
  });
}

function ocrClean(data) {
  const lines = [];
  let score = 0;
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        let letters = 0;
        let lineScore = 0;
        const words = [];
        const all = line.words.map(wd => wd.text).join(' ');
        const arabic = (all.match(/[\u0600-\u06FF]/g) || []).length;
        const latin = (all.match(/[A-Za-z]/g) || []).length;
        for (const wd of line.words) {
          const t = wd.text.replace(/[\u200e\u200f]/g, '').trim();
          const n = (t.match(/[\p{L}\p{N}]/gu) || []).length;
          if (!n) continue;
          if (n === 1 && (!/^[\p{N}و]$/u.test(t) || wd.confidence < 90)) continue;
          if (wd.confidence < 50) continue;
          const isLatin = /[A-Za-z]/.test(t);
          const isArabic = /[\u0600-\u06FF]/.test(t);
          if (arabic >= latin && isLatin && wd.confidence < 90) continue;
          if (latin > arabic && isArabic && wd.confidence < 90) continue;
          words.push(t);
          letters += n;
          lineScore += n * wd.confidence / 100;
        }
        if (letters >= 3 && words.some(w => w.length >= 2)) {
          lines.push(words.join(' '));
          score += lineScore;
        }
      }
    }
  }
  return { text: lines.join('\n'), score };
}

function ocrInsert(lines) {
  caretForInsert();
  let node = getSelection().anchorNode;
  while (node && node.parentNode !== editor) node = node.parentNode;
  const nodes = lines.map(l => {
    const div = document.createElement('div');
    div.dir = 'auto';
    div.textContent = l;
    return div;
  });
  if (!node || node === editor) {
    editor.append(...nodes);
  } else if (!node.textContent.trim() && !(node.querySelector && node.querySelector('img'))) {
    node.replaceWith(...nodes);
  } else {
    node.after(...nodes);
  }
  const r = document.createRange();
  r.selectNodeContents(nodes[nodes.length - 1]);
  r.collapse(false);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  editor.dispatchEvent(new Event('input'));
}

async function runOcr(canvas) {
  ocrLast = canvas;
  ocrStep = 0;
  ocrShow('أجهّز القراءة...', 0, false);
  try {
    const worker = await getOcrWorker();
    const gray = ocrGray(canvas);
    const versions = [ocrBinaryCanvas(gray), ocrGrayCanvas(gray)];
    let best = { text: '', score: 0 };
    for (let k = 0; k < versions.length; k++) {
      ocrStep = k + 1;
      const res = await ocrGuard(worker.recognize(versions[k], {}, { blocks: true, text: false }), 90000);
      const r = ocrClean(res.data);
      if (r.score > best.score) best = r;
    }
    if (!best.text) {
      ocrShow('ما لقيت كلام واضح في الصورة. قرّب أكثر وخل الإضاءة زينة.', 1, true);
      return;
    }
    ocrBox.hidden = true;
    ocrInsert(best.text.split('\n'));
  } catch (e) {
    if (ocrWorker) {
      try { ocrWorker.terminate(); } catch (_) {}
    }
    ocrWorker = null;
    const why = (e && e.message) || String(e) || 'خطأ ما نعرفه';
    ocrShow('ما قدرت أقرا الكلام. السبب: ' + why, 1, true);
  }
}

$('#ocrRetry').addEventListener('click', () => {
  if (ocrLast) runOcr(ocrLast);
});
$('#ocrCancel').addEventListener('click', () => {
  ocrBox.hidden = true;
});

$('#btnOcr').addEventListener('mousedown', e => e.preventDefault());
$('#btnOcr').addEventListener('click', () => openCamera('ocr'));
