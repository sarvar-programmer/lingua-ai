import { useEffect, useMemo, useRef, useState } from 'react';
import { explainText } from '../lib/ai.js';
import { makeLesson } from '../lib/lessons.js';
import { newCard, idbGet, idbSet } from '../lib/storage.js';
import PdfView from './PdfView.jsx';
import { ocrPdfBuffer } from '../lib/books.js';
import { exportSearchablePdf } from '../lib/exportPdf.js';
import { speak, stopSpeaking } from '../lib/speech.js';
import { useLocalStorage } from '../lib/storage.js';

const SIZES = [15, 17, 19, 22];

export default function Reader({ books, setBooks, settings, cards, addCards, active, setActive, openLesson, go }) {
  const [pos, setPos] = useLocalStorage('lingua-reader', { bookId: null, part: 0, size: 1 });
  const book = books.find((b) => b.id === (pos.bookId || active.bookId)) || books[0];
  const [pop, setPop] = useState(null); // { word, sentence, loading, data, error }
  const topRef = useRef(null);

  const [pdfBuf, setPdfBuf] = useState(undefined); // undefined = tekshirilmoqda, null = yo'q
  const [pdfPart, setPdfPart] = useState(0);
  const fileRef = useRef(null);
  const [ocr, setOcr] = useState(null); // skaner sahifalar uchun OCR so'z qatlamlari
  const [needsOcr, setNeedsOcr] = useState(false);
  const [ocrBusy, setOcrBusy] = useState('');
  const [ocrErr, setOcrErr] = useState('');
  const ocrSignal = useRef({ cancelled: false });
  const view = pdfBuf && pos.view !== 'text' ? 'pdf' : 'text';

  useEffect(() => {
    let alive = true;
    setPdfBuf(undefined);
    setOcr(null);
    setNeedsOcr(false);
    setOcrErr('');
    if (book) {
      idbGet('ocr:' + book.id).then((v) => { if (alive) setOcr(Array.isArray(v) ? v : null); }).catch(() => {});
      idbGet('pdf:' + book.id)
        .then(async (b) => {
          const buf = b && typeof b.arrayBuffer === 'function' ? await b.arrayBuffer() : b;
          if (alive) setPdfBuf(buf || null);
        })
        .catch(() => alive && setPdfBuf(null));
    }
    return () => { alive = false; };
  }, [book?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const normParts = useMemo(() => (book ? book.parts.map((p) => p.text.replace(/\s+/g, ' ')) : []), [book]);
  const hasPages = !!book?.parts.some((p) => p.pageFrom);
  const pdfPageNo = pos.pdfPage || 1;
  useEffect(() => {
    if (!hasPages) return;
    let idx = 0;
    book.parts.forEach((p, i) => { if (p.pageFrom && p.pageFrom <= pdfPageNo) idx = i; });
    setPdfPart(idx);
  }, [pdfPageNo, hasPages, book?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const savePartPages = (found) => {
    setBooks?.((prev) => prev.map((x) => (x.id !== book.id ? x : { ...x, parts: x.parts.map((p, i) => (found[i] && !p.pageFrom ? { ...p, pageFrom: found[i] } : p)) })));
  };
  const onPageText = (raw) => {
    if (hasPages) return;
    const t = raw.replace(/\s+/g, ' ').trim();
    if (t.length < 30) return;
    const votes = new Map();
    for (let k = 0; k < 6; k++) {
      const at = Math.floor(((t.length - 40) * k) / 5);
      const sample = t.slice(Math.max(0, at), Math.max(0, at) + 40);
      const i = normParts.findIndex((p) => p.includes(sample));
      if (i >= 0) votes.set(i, (votes.get(i) || 0) + 1);
    }
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) setPdfPart(best[0]);
  };
  const attachPdf = async (f) => {
    if (!f) return;
    try {
      await idbSet('pdf:' + book.id, f);
    } catch {
      await idbSet('pdf:' + book.id, await f.arrayBuffer());
    }
    setBooks?.((prev) => prev.map((x) => (x.id === book.id ? { ...x, hasPdf: true, pdfError: false } : x)));
    const v = await idbGet('pdf:' + book.id);
    setPdfBuf(v && typeof v.arrayBuffer === 'function' ? await v.arrayBuffer() : v);
  };

  const runOcr = async () => {
    setOcrErr('');
    setNeedsOcr(false);
    ocrSignal.current = { cancelled: false };
    setOcrBusy('OCR boshlanmoqda…');
    try {
      const layers = await ocrPdfBuffer(pdfBuf, setOcrBusy, ocrSignal.current, ocr);
      await idbSet('ocr:' + book.id, layers);
      setOcr(layers);
      setBooks?.((prev) => prev.map((x) => (x.id === book.id ? { ...x, hasOcr: true } : x)));
    } catch (e) {
      setOcrErr('OCR bajarilmadi: ' + (e.message || e));
    } finally {
      setOcrBusy('');
    }
  };

  /** Asl PDF (+ OCR bo'lsa, ko'rinmas matn qatlami bilan) yuklab olinadi. */
  const downloadPdf = async () => {
    setOcrErr('');
    try {
      const bytes = await exportSearchablePdf(pdfBuf, ocr);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${book.title}${ocr?.some((l) => l && l.length) ? ' (qidiriladigan)' : ''}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setOcrErr("PDF tayyorlab bo'lmadi: " + (e.message || e));
    }
  };

  const partIdx = book ? Math.min(view === 'pdf' ? pdfPart : pos.part, book.parts.length - 1) : 0;
  const part = book?.parts[partIdx];
  const lesson = book ? makeLesson(book, partIdx) : null;
  const size = SIZES[Math.min(pos.size ?? 1, SIZES.length - 1)];

  useEffect(() => { topRef.current?.scrollIntoView?.({ block: 'start' }); setPop(null); stopSpeaking(); }, [book?.id, partIdx]);

  const paragraphs = useMemo(
    () => (part ? part.text.split(/\n{2,}|\r\n{2,}/).map((p) => p.trim()).filter(Boolean) : []),
    [part]
  );

  if (!book) {
    return (
      <div className="empty card">
        <div className="big">📖</div>
        <h2>Avval kitob yuklang</h2>
        <button className="btn primary" onClick={() => go('library')}>Kutubxonaga o'tish</button>
      </div>
    );
  }

  const set = (patch) => setPos({ ...pos, bookId: book.id, part: view === 'pdf' ? pos.part : partIdx, ...patch });

  const sentenceOf = (text, word) => {
    const m = text.match(/[^.!?]+[.!?]*/g) || [text];
    return (m.find((s) => s.includes(word)) || text).trim();
  };

  const lookup = async (raw, para) => {
    const word = raw.replace(/^[^\p{L}]+|[^\p{L}'’-]+$/gu, '');
    if (!word) return;
    const sentence = sentenceOf(para, raw);
    setPop({ word, sentence, loading: true });
    speak(word, { rate: 0.8 });
    try {
      const data = await explainText(word, sentence, settings.level);
      setPop({ word, sentence, data });
    } catch (e) {
      setPop({ word, sentence, error: e.message });
    }
  };

  const inDict = pop && cards.some((c) => c.id === pop.word.toLowerCase() && (c.lessons || []).includes(lesson.key));
  const add = () => {
    const d = pop.data || {};
    addCards([newCard({ word: pop.word, uz: d.uz, definition: d.explanation_uz, example: d.example || pop.sentence, example_uz: d.example_uz }, book.title, lesson)]);
  };

  const render = (para) =>
    para.split(/(\s+)/).map((t, i) =>
      /^\s+$/.test(t) ? t : <span key={i} className="w" onClick={() => lookup(t, para)}>{t}</span>
    );

  return (
    <div>
      <div className="page-head">
        <div className="row spread">
          <div>
            <h1>📖 {book.title}</h1>
            <p style={{ margin: 0 }}>Kitob sifatida o'qing. Istalgan so'zni bossangiz — tarjimasi chiqadi va lug'atga qo'shiladi.</p>
          </div>
          <div className="row">
            {books.length > 1 && (
              <select style={{ width: 200 }} value={book.id} onChange={(e) => setPos({ bookId: e.target.value, part: 0, size: pos.size })}>
                {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
              </select>
            )}
            {view === 'text' && <>
            <button className="btn sm" disabled={(pos.size ?? 1) <= 0} onClick={() => set({ size: (pos.size ?? 1) - 1 })}>A−</button>
            <button className="btn sm" disabled={(pos.size ?? 1) >= SIZES.length - 1} onClick={() => set({ size: (pos.size ?? 1) + 1 })}>A+</button>
            </>}
          </div>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 14 }}>
        {pdfBuf && (
          <div className="seg">
            <button className={view === 'pdf' ? 'on' : ''} onClick={() => set({ view: 'pdf' })}>📄 Asl holida (PDF)</button>
            <button className={view === 'text' ? 'on' : ''} onClick={() => set({ view: 'text' })}>Aa Matn rejimi</button>
          </div>
        )}
        {pdfBuf && needsOcr && !ocrBusy && (
          <button className="btn sm primary" onClick={runOcr}>🔎 Skaner sahifalarni matnga aylantirish (OCR)</button>
        )}
        {ocrBusy && (
          <>
            <span className="spinner" /> <span className="muted small">{ocrBusy}</span>
            <button className="btn sm" onClick={() => { ocrSignal.current.cancelled = true; }}>⏹ To'xtatish (tayyor qismi saqlanadi)</button>
          </>
        )}
        {pdfBuf && !ocrBusy && (
          <button className="btn sm" onClick={downloadPdf}>⬇ PDF yuklab olish{ocr?.some((l) => l && l.length) ? ' (qidiriladigan)' : ''}</button>
        )}
        {ocrErr && <div className="alert err" style={{ margin: 0 }}>{ocrErr}</div>}
        {pdfBuf === null && book.pdfError && (
          <div className="alert err" style={{ margin: 0 }}>PDF qurilma xotirasiga saqlanmadi (joy yetmagan bo'lishi mumkin). Quyidagi tugma bilan qayta biriktirib ko'ring.</div>
        )}
        {pdfBuf === null && (
          <>
            <input ref={fileRef} type="file" accept=".pdf" hidden onChange={(e) => attachPdf(e.target.files[0])} />
            <button className="btn sm" onClick={() => fileRef.current?.click()}>📄 Asl PDF'ni biriktirish</button>
            <span className="muted small">Kitobni PDF'dagi asl ko'rinishida o'qish uchun shu kitobning PDF faylini tanlang.</span>
          </>
        )}
      </div>

      {view === 'pdf' ? (
        <div>
          <div className="row spread" style={{ marginBottom: 10 }}>
            <div className="row">
              <span className="tag teal">📍 {part.title}</span>
              {hasPages && (
                <select
                  className="unit-select"
                  value={partIdx}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    const pf = book.parts[i].pageFrom;
                    if (pf) { setPop(null); setPdfPart(i); setPos({ ...pos, bookId: book.id, pdfPage: pf }); }
                  }}
                >
                  {book.parts.map((p, i) => <option key={p.id} value={i} disabled={!p.pageFrom}>{p.title}{p.pageFrom ? ` · ${p.pageFrom}-bet` : ''}</option>)}
                </select>
              )}
            </div>
            <button className="btn sm primary" onClick={() => openLesson(book.id, partIdx)}>🎓 Shu qismdan dars</button>
          </div>
          <PdfView
            buffer={pdfBuf}
            page={pos.pdfPage || 1}
            setPage={(n) => { setPop(null); setPos({ ...pos, bookId: book.id, pdfPage: n }); }}
            onPageText={onPageText}
            ocr={ocr}
            onNoText={() => setNeedsOcr(true)}
            parts={book.parts}
            onPartPages={savePartPages}
            onWord={lookup}
          />
        </div>
      ) : (
      <div className="reader-layout">
        <div className="card part-list">
          {book.parts.map((p, i) => (
            <button key={p.id} className={`part-btn ${i === partIdx ? 'active' : ''}`} onClick={() => set({ part: i })}>
              <span>{p.title}</span>
            </button>
          ))}
        </div>
        <div>
          <div ref={topRef} />
          <div className="row spread" style={{ marginBottom: 12 }}>
            <span className="tag">{part.title} · {partIdx + 1}/{book.parts.length}</span>
            <div className="row">
              <button className="btn sm" onClick={() => speak(part.text.slice(0, 3000), { rate: 0.9 })}>🔊 Tinglash</button>
              <button className="btn sm" onClick={stopSpeaking}>■</button>
              <button className="btn sm primary" onClick={() => openLesson(book.id, partIdx)}>🎓 Shu qismdan dars</button>
            </div>
          </div>
          <div className="card reader-page" style={{ fontSize: size }}>
            {paragraphs.map((p, i) => <p key={i}>{render(p)}</p>)}
          </div>
          <div className="row spread" style={{ marginTop: 16 }}>
            <button className="btn" disabled={partIdx === 0} onClick={() => set({ part: partIdx - 1 })}>← Oldingi</button>
            <button className="btn primary" disabled={partIdx >= book.parts.length - 1} onClick={() => set({ part: partIdx + 1 })}>Keyingi →</button>
          </div>
        </div>
      </div>
      )}

      {pop && (
        <div className="card word-pop">
          <div className="row spread">
            <div className="row"><b style={{ fontSize: 20 }}>{pop.word}</b>
              <button className="btn sm ghost" onClick={() => speak(pop.word, { rate: 0.8 })}>🔊</button></div>
            <button className="btn sm ghost" onClick={() => setPop(null)}>✕</button>
          </div>
          {pop.loading && <div className="row"><span className="spinner" /> Tarjima qilinmoqda…</div>}
          {pop.error && <div className="alert err">{pop.error}</div>}
          {pop.data && (
            <>
              <div><b>{pop.data.uz}</b></div>
              <div className="muted small">{pop.data.explanation_uz}</div>
              {pop.data.example && <div className="example">{pop.data.example}<br /><span className="muted">{pop.data.example_uz}</span></div>}
              <button className="btn sm primary" disabled={inDict} onClick={add} style={{ marginTop: 8 }}>
                {inDict ? "✓ Lug'atda" : `+ Lug'atga (${lesson.label.split(' · ').pop()})`}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
