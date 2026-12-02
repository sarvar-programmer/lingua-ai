import { useEffect, useRef, useState } from 'react';

/**
 * OCR so'zlarini (nisbiy koordinatalar) rasm ustiga ko'rinmas, belgilanadigan va bosiladigan matn qatlami sifatida chizadi.
 * Rasm o'zgarmaydi. Qaytaradi: sahifaning oddiy matni.
 */
function drawOcrLayer(box, words, W, H) {
  box.innerHTML = '';
  const spans = [];
  const frag = document.createDocumentFragment();
  for (const [t, x0, y0, x1, y1] of words) {
    const sp = document.createElement('span');
    sp.className = 'ocrw';
    sp.textContent = t;
    const h = Math.max(4, (y1 - y0) * H);
    sp.style.left = `${x0 * W}px`;
    sp.style.top = `${y0 * H}px`;
    sp.style.fontSize = `${h}px`;
    sp.style.lineHeight = `${h}px`;
    sp.dataset.w = String((x1 - x0) * W);
    spans.push(sp);
    frag.appendChild(sp);
    frag.appendChild(document.createTextNode(' '));
  }
  box.appendChild(frag);
  // so'z kengligini OCR qutisiga moslaymiz (avval hammasini o'lchaymiz, keyin yozamiz)
  const natural = spans.map((sp) => sp.scrollWidth || 1);
  spans.forEach((sp, i) => {
    const k = Number(sp.dataset.w) / natural[i];
    if (isFinite(k) && k > 0) sp.style.transform = `scaleX(${k})`;
  });
  return words.map((w) => w[0]).join(' ');
}

/** PDF'ni asl holida (sahifa-sahifa, rasm kabi) ko'rsatadi. So'zni bossangiz onWord chaqiriladi. */
export default function PdfView({ buffer, page, setPage, onWord, onPageText, parts, onPartPages, ocr, onNoText }) {
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState('');
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(true);
  const [width, setWidth] = useState(0);
  const wrap = useRef(null);
  const canvas = useRef(null);
  const text = useRef(null);
  const total = doc?.numPages || 0;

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
        if (!dead) setDoc(loaded);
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

  useEffect(() => {
    if (!doc || !width) return undefined;
    let dead = false;
    let task = null;
    (async () => {
      setBusy(true);
      try {
        const n = Math.min(Math.max(1, page), doc.numPages);
        const pg = await doc.getPage(n);
        if (dead) return;
        const base = pg.getViewport({ scale: 1 });
        const scale = ((width - 2) / base.width) * zoom;
        const vp = pg.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const c = canvas.current;
        c.width = Math.floor(vp.width * dpr);
        c.height = Math.floor(vp.height * dpr);
        c.style.width = `${Math.floor(vp.width)}px`;
        c.style.height = `${Math.floor(vp.height)}px`;
        task = pg.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
        await task.promise;
        if (dead) return;
        const box = text.current;
        box.innerHTML = '';
        box.style.width = c.style.width;
        box.style.height = c.style.height;
        box.style.setProperty('--scale-factor', String(scale));
        box.style.setProperty('--total-scale-factor', String(scale));
        const pdfjs = await import('pdfjs-dist');
        if (pdfjs.TextLayer) {
          await new pdfjs.TextLayer({ textContentSource: pg.streamTextContent(), container: box, viewport: vp }).render();
        }
        box.style.width = c.style.width; // pdf.js 5+ o'lchamni o'zi (murakkab CSS bilan) yozib qo'yadi — aniq piksellarga qaytaramiz
        box.style.height = c.style.height;
        const tc = await pg.getTextContent();
        let pageText = tc.items.map((i) => i.str).join(' ');
        if (!pageText.replace(/\s/g, '')) {
          // Skaner qilingan sahifa: matn yo'q. OCR so'zlarini rasm ustiga ko'rinmas matn sifatida qo'yamiz.
          const words = ocr?.[n - 1];
          if (words) {
            if (words.length) pageText = drawOcrLayer(box, words, parseFloat(c.style.width), parseFloat(c.style.height));
          } else if (!dead) {
            onNoText?.(n);
          }
        }
        if (onPageText && !dead) onPageText(pageText, n);
        setBusy(false);
      } catch (e) {
        if (!dead && e?.name !== 'RenderingCancelledException') setErr('Sahifani chizib bo\'lmadi: ' + (e.message || e));
      }
    })();
    return () => {
      dead = true;
      task?.cancel?.();
    };
  }, [doc, page, zoom, width, ocr]); // eslint-disable-line react-hooks/exhaustive-deps

  const tap = (e) => {
    if (window.getSelection?.().toString()) return; // matn belgilanayotgan bo'lsa, bosish hisoblanmaydi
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
    if (!node || node.nodeType !== 3) return;
    const s = node.data;
    const ch = /[\p{L}'’-]/u;
    let a = Math.min(off ?? 0, s.length);
    let b = a;
    while (a > 0 && ch.test(s[a - 1])) a--;
    while (b < s.length && ch.test(s[b])) b++;
    const word = s.slice(a, b).replace(/^[-'’]+|[-'’]+$/g, '');
    if (!word || !/\p{L}/u.test(word)) return;
    const span = node.parentElement;
    const ctx = [span?.previousElementSibling?.textContent, s, span?.nextElementSibling?.textContent].filter(Boolean).join(' ');
    onWord(word, ctx);
  };

  const go = (n) => setPage(Math.min(Math.max(1, n), total || 1));

  if (err) return <div className="alert err">{err}</div>;
  return (
    <div>
      <div className="row spread pdf-bar">
        <div className="row">
          <button className="btn sm" disabled={page <= 1} onClick={() => go(page - 1)}>◀</button>
          <input
            className="pdf-page-input"
            type="number"
            min="1"
            max={total || 1}
            value={page}
            onChange={(e) => e.target.value && go(Number(e.target.value))}
          />
          <span className="muted small">/ {total || '…'}</span>
          <button className="btn sm" disabled={page >= total} onClick={() => go(page + 1)}>▶</button>
        </div>
        <div className="row">
          <button className="btn sm" disabled={zoom <= 0.6} onClick={() => setZoom(Math.max(0.6, +(zoom - 0.25).toFixed(2)))}>−</button>
          <span className="small muted">{Math.round(zoom * 100)}%</span>
          <button className="btn sm" disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, +(zoom + 0.25).toFixed(2)))}>＋</button>
        </div>
      </div>
      <div className="pdf-wrap" ref={wrap}>
        {(busy || !doc) && <div className="pdf-loading"><span className="spinner" /> Sahifa yuklanmoqda…</div>}
        <div className="pdf-page">
          <canvas ref={canvas} />
          <div ref={text} className="textLayer" onClick={tap} />
        </div>
      </div>
      <div className="row spread" style={{ marginTop: 12 }}>
        <button className="btn" disabled={page <= 1} onClick={() => { go(page - 1); wrap.current?.scrollIntoView({ block: 'start' }); }}>← Oldingi sahifa</button>
        <button className="btn primary" disabled={page >= total} onClick={() => { go(page + 1); wrap.current?.scrollIntoView({ block: 'start' }); }}>Keyingi sahifa →</button>
      </div>
    </div>
  );
}
