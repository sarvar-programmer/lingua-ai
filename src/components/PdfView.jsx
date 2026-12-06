import { useEffect, useRef, useState } from 'react';
import { idbGet, idbSet } from '../lib/storage.js';

/* ---------- Skaner qilingan sahifalar uchun OCR (bir martalik, natijasi saqlanadi) ---------- */
let workerPromise = null;
let ocrQueue = Promise.resolve();
const getWorker = () => {
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(({ createWorker }) => createWorker('eng')).catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
};

/** Tesseract natijasidan so'zlar va ularning joyini (0..1 oralig'ida) oladi. v4/v5 (words) va v6 (blocks) formatlari qo'llab-quvvatlanadi. */
export function extractWords(data, W, H) {
  let words = Array.isArray(data?.words) ? data.words : null;
  if (!words || !words.length) {
    words = [];
    for (const b of data?.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) words.push(w);
  }
  return words
    .filter((w) => w?.text && w.text.trim() && w.bbox)
    .map((w) => ({ t: w.text.trim(), x0: w.bbox.x0 / W, y0: w.bbox.y0 / H, x1: w.bbox.x1 / W, y1: w.bbox.y1 / H }));
}

function ocrPage(pg) {
  const job = ocrQueue.then(async () => {
    const base = pg.getViewport({ scale: 1 });
    const scale = Math.min(3, Math.max(1.5, 1700 / base.width));
    const vp = pg.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const w = await getWorker();
    const r = await w.recognize(c, {}, { blocks: true });
    const out = extractWords(r.data, c.width, c.height);
    c.width = c.height = 0;
    return out;
  });
  ocrQueue = job.catch(() => {});
  return job;
}

/** So'z bosilganda: matn qatlamidagi so'zni (yoki OCR so'zini) topadi. */
function wordAt(e) {
  const t = e.target;
  if (t?.dataset?.w) {
    const sib = [];
    let p = t.previousElementSibling;
    for (let i = 0; i < 6 && p; i++, p = p.previousElementSibling) sib.unshift(p.dataset.w);
    let n = t.nextElementSibling;
    const after = [];
    for (let i = 0; i < 8 && n; i++, n = n.nextElementSibling) after.push(n.dataset.w);
    const word = t.dataset.w.replace(/^[^\p{L}]+|[^\p{L}'’-]+$/gu, '');
    return word ? { word, ctx: [...sib, t.dataset.w, ...after].join(' ') } : null;
  }
  let node;
  let off;
  if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(e.clientX, e.clientY);
    node = r?.startContainer;
    off = r?.startOffset;
  } else if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(e.clientX, e.clientY);
    node = p?.offsetNode;
    off = p?.offset;
  }
  if (!node || node.nodeType !== 3) return null;
  const s = node.data;
  const ch = /[\p{L}'’-]/u;
  let a = Math.min(off ?? 0, s.length);
  let b = a;
  while (a > 0 && ch.test(s[a - 1])) a--;
  while (b < s.length && ch.test(s[b])) b++;
  const word = s.slice(a, b).replace(/^[-'’]+|[-'’]+$/g, '');
  if (!word || !/\p{L}/u.test(word)) return null;
  const span = node.parentElement;
  const ctx = [span?.previousElementSibling?.textContent, s, span?.nextElementSibling?.textContent].filter(Boolean).join(' ');
  return { word, ctx };
}

/** Bitta sahifa: ko'rinadigan bo'lsa chiziladi, uzoqlashsa xotiradan bo'shatiladi. */
function PdfPage({ doc, n, pageWidth, ratio, onWord, ocr, register }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const textBox = useRef(null);
  const [vis, setVis] = useState(false);
  const [ocrWords, setOcrWords] = useState(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const h = Math.round(pageWidth * ratio);

  useEffect(() => {
    register(n, wrap.current);
    const io = new IntersectionObserver(([en]) => setVis(en.isIntersecting), { rootMargin: '1400px 0px' });
    io.observe(wrap.current);
    return () => io.disconnect();
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = canvas.current;
    if (!vis || !pageWidth) {
      if (c) { c.width = 0; c.height = 0; }
      if (textBox.current) textBox.current.innerHTML = '';
      setOcrWords(null);
      return undefined;
    }
    let dead = false;
    let task = null;
    (async () => {
      try {
        const pg = await doc.getPage(n);
        if (dead) return;
        const base = pg.getViewport({ scale: 1 });
        const scale = pageWidth / base.width;
        const vp = pg.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        c.width = Math.floor(vp.width * dpr);
        c.height = Math.floor(vp.height * dpr);
        c.style.width = `${Math.floor(vp.width)}px`;
        c.style.height = `${Math.floor(vp.height)}px`;
        task = pg.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
        await task.promise;
        if (dead) return;
        const box = textBox.current;
        box.innerHTML = '';
        box.style.setProperty('--scale-factor', String(scale));
        box.style.setProperty('--total-scale-factor', String(scale));
        const pdfjs = await import('pdfjs-dist');
        let hasText = false;
        if (pdfjs.TextLayer) {
          const tc = await pg.getTextContent();
          hasText = tc.items.filter((i) => i.str && i.str.trim()).length >= 5;
          if (hasText) await new pdfjs.TextLayer({ textContentSource: tc, container: box, viewport: vp }).render();
        }
        box.style.width = c.style.width;
        box.style.height = c.style.height;
        if (!hasText) {
          // Skaner qilingan sahifa: ko'rinishi o'zgarmaydi, ustiga ko'rinmas (tanlanadigan) matn qatlami qo'yiladi
          let words = await ocr.get(n);
          if (!words && !dead) {
            setOcrBusy(true);
            try {
              words = await ocrPage(pg);
              await ocr.put(n, words);
            } catch { words = null; }
            if (!dead) setOcrBusy(false);
          }
          if (!dead && words) setOcrWords(words);
        }
      } catch (e) {
        /* RenderingCancelled yoki hujjat yopilgan */
      }
    })();
    return () => {
      dead = true;
      task?.cancel?.();
    };
  }, [vis, pageWidth, doc, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const W = pageWidth;
  return (
    <div ref={wrap} className="pdf-page-wrap" data-page={n} style={{ width: W, height: h }}>
      <canvas ref={canvas} />
      <div ref={textBox} className="textLayer" onClick={(e) => { if (window.getSelection?.().toString()) return; const r = wordAt(e); if (r) onWord(r.word, r.ctx); }} />
      {ocrWords && (
        <div className="ocrLayer" style={{ width: W, height: h }} onClick={(e) => { const r = wordAt(e); if (r) onWord(r.word, r.ctx); }}>
          {ocrWords.map((w, i) => {
            const hh = (w.y1 - w.y0) * h;
            return (
              <span key={i} data-w={w.t} style={{ left: w.x0 * W, top: w.y0 * h, width: (w.x1 - w.x0) * W, height: hh, fontSize: Math.max(6, hh * 0.8), lineHeight: `${hh}px` }}>{w.t}</span>
            );
          })}
        </div>
      )}
      {ocrBusy && <div className="pdf-ocr-badge"><span className="spinner" /> Matn aniqlanmoqda…</div>}
      <span className="pdf-page-num">{n}</span>
    </div>
  );
}

/**
 * PDF'ni xuddi Chrome/PDF dasturlaridagidek (rasmlar, joylashuv o'zgarmagan holda) uzluksiz varaqlanadigan elektron kitob qilib ko'rsatadi.
 * So'zni bossangiz onWord chaqiriladi. Skaner qilingan sahifalarga ko'rinmas matn qatlami (OCR) qo'shiladi.
 */
export default function PdfView({ buffer, page, setPage, onWord, parts, onPartPages, cacheKey }) {
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState('');
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [sizes, setSizes] = useState([]);
  const wrap = useRef(null);
  const els = useRef([]);
  const cur = useRef(1);
  const setPageRef = useRef(setPage);
  setPageRef.current = setPage;
  const store = useRef({ map: null, timer: null });
  const total = doc?.numPages || 0;
  const shownPage = total ? Math.min(Math.max(1, page), total) : page;

  // OCR natijalari ombori (kitob bo'yicha IndexedDB'da saqlanadi)
  const ocr = useRef({
    get: async (n) => {
      const s = store.current;
      if (!s.map) s.map = (cacheKey && (await idbGet(cacheKey).catch(() => null))) || {};
      return s.map[n] || null;
    },
    put: async (n, words) => {
      const s = store.current;
      if (!s.map) s.map = {};
      s.map[n] = words;
      clearTimeout(s.timer);
      s.timer = setTimeout(() => cacheKey && idbSet(cacheKey, s.map).catch(() => {}), 800);
    },
  });
  useEffect(() => { store.current = { map: null, timer: null }; }, [cacheKey]);

  useEffect(() => {
    let dead = false;
    let loaded = null;
    setDoc(null);
    setErr('');
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = `${import.meta.env.BASE_URL}pdf.worker.min.mjs`;
        loaded = await pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
        if (dead) return;
        const p1 = await loaded.getPage(1);
        const v = p1.getViewport({ scale: 1 });
        const first = [v.width, v.height];
        setSizes(new Array(loaded.numPages).fill(first));
        setDoc(loaded);
        // qolgan sahifalar o'lchamlari (har xil bo'lishi mumkin) — fonda aniqlanadi
        const arr = new Array(loaded.numPages).fill(first);
        let changed = false;
        for (let i = 2; i <= loaded.numPages && !dead; i++) {
          const pg = await loaded.getPage(i);
          const vv = pg.getViewport({ scale: 1 });
          if (Math.abs(vv.width - first[0]) > 1 || Math.abs(vv.height - first[1]) > 1) { arr[i - 1] = [vv.width, vv.height]; changed = true; }
          pg.cleanup();
          if (i % 25 === 0 && changed && !dead) { setSizes(arr.slice()); changed = false; }
        }
        if (changed && !dead) setSizes(arr.slice());
      } catch (e) {
        if (!dead) setErr("PDF'ni ochib bo'lmadi: " + (e.message || e));
      }
    })();
    return () => {
      dead = true;
      loaded?.destroy?.();
    };
  }, [buffer]);

  // Darslar (Unit) qaysi sahifadan boshlanishini bilmasak, PDF matnidan qidirib topamiz (bir marta)
  useEffect(() => {
    if (!doc || !parts?.length || !onPartPages || parts.every((p) => p.pageFrom)) return undefined;
    let dead = false;
    (async () => {
      const norm = (t) => String(t).replace(/\s+/g, ' ').trim();
      const samples = parts.map((p) => norm(p.text).slice(0, 40));
      const short = samples.map((x) => x.slice(0, 16));
      const found = new Array(parts.length).fill(undefined);
      let j = 0;
      for (let n = 1; n <= doc.numPages && j < parts.length && !dead; n++) {
        const pg = await doc.getPage(n);
        const tc = await pg.getTextContent();
        const txt = norm(tc.items.map((i) => i.str).join(' '));
        while (j < parts.length && (txt.includes(samples[j]) || (short[j].length >= 12 && txt.includes(short[j])))) {
          found[j] = n;
          j++;
        }
        pg.cleanup();
      }
      if (!dead && found.some(Boolean)) onPartPages(found);
    })().catch(() => {});
    return () => { dead = true; };
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const measure = () => setWidth(el.clientWidth);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  // Varaqlanganda joriy sahifani aniqlash
  useEffect(() => {
    if (!doc) return undefined;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        let best = cur.current;
        for (let n = 1; n < els.current.length; n++) {
          const e = els.current[n];
          if (!e) continue;
          const r = e.getBoundingClientRect();
          if (r.bottom > 140) { best = n; break; }
        }
        if (best !== cur.current) {
          cur.current = best;
          setPageRef.current(best);
        }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [doc]);

  // Tashqaridan sahifa o'zgartirilsa (input, unit tanlash) — shu sahifaga o'tamiz
  useEffect(() => {
    if (!doc || !width || shownPage === cur.current) return;
    const e = els.current[shownPage];
    if (e) {
      cur.current = shownPage;
      e.scrollIntoView({ block: 'start' });
    }
  }, [shownPage, doc, width, sizes.length]);

  const go = (n) => setPage(Math.min(Math.max(1, n), total || 1));
  const pageW = Math.max(200, Math.floor(width * zoom));

  if (err) return <div className="alert err">{err}</div>;
  return (
    <div>
      <div className="row spread pdf-bar">
        <div className="row">
          <button className="btn sm" disabled={shownPage <= 1} onClick={() => go(shownPage - 1)}>◀</button>
          <input className="pdf-page-input" type="number" min="1" max={total || 1} value={shownPage} onChange={(e) => e.target.value && go(Number(e.target.value))} />
          <span className="muted small">/ {total || '…'}</span>
          <button className="btn sm" disabled={shownPage >= total} onClick={() => go(shownPage + 1)}>▶</button>
        </div>
        <div className="row">
          <button className="btn sm" disabled={zoom <= 0.6} onClick={() => setZoom(Math.max(0.6, +(zoom - 0.25).toFixed(2)))}>−</button>
          <span className="small muted">{Math.round(zoom * 100)}%</span>
          <button className="btn sm" disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, +(zoom + 0.25).toFixed(2)))}>＋</button>
        </div>
      </div>
      <div className={`pdf-wrap ${zoom > 1 ? 'zoomed' : ''}`} ref={wrap}>
        {!doc && <div className="pdf-loading"><span className="spinner" /> PDF yuklanmoqda…</div>}
        {doc && width > 0 && Array.from({ length: total }, (_, i) => {
          const s = sizes[i] || sizes[0] || [1, 1.4];
          return (
            <PdfPage
              key={i + 1}
              n={i + 1}
              doc={doc}
              pageWidth={pageW}
              ratio={s[1] / s[0]}
              onWord={onWord}
              ocr={ocr.current}
              register={(n, e) => { els.current[n] = e; }}
            />
          );
        })}
      </div>
    </div>
  );
}
