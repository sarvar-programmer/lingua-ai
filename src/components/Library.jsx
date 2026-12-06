import { useRef, useState } from 'react';
import { idbSet } from '../lib/storage.js';
import { makeBook, readBookFile, splitIntoParts, splitByHeadings, bookKind } from '../lib/books.js';

export default function Library({ books, setBooks, done, cache, setCache, setDone, setCards, openLesson, openReader }) {
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const signal = useRef({ cancelled: false });

  const handleFiles = async (files) => {
    setError('');
    setBusy(true);
    signal.current = { cancelled: false };
    try {
      const added = [];
      for (const f of files) {
        const meta = {};
        const text = await readBookFile(f, setStatus, signal.current, meta);
        const bk = makeBook(f, text, meta);
        if (/\.pdf$/i.test(f.name)) {
          // Katta PDF xotirada ushlanmasligi uchun avval faylning o'zi (Blob), bo'lmasa ArrayBuffer saqlanadi
          try { navigator.storage?.persist?.(); } catch { /* ignore */ }
          try { await idbSet('pdf:' + bk.id, f); bk.hasPdf = true; } catch {
            try { await idbSet('pdf:' + bk.id, await f.arrayBuffer()); bk.hasPdf = true; } catch { bk.pdfError = true; }
          }
        }
        added.push(bk);
      }
      setBooks((prev) => [...prev, ...added]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const remove = (b) => {
    if (!confirm(`«${b.title}» kitobini o'chirasizmi? Uning darslari ham o'chadi.`)) return;
    setBooks((prev) => prev.filter((x) => x.id !== b.id));
    idbSet('pdf:' + b.id, null).catch(() => {});
    idbSet('ocr:' + b.id, null).catch(() => {});
    setCache((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(b.id + ':'))));
    setDone((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(b.id + ':'))));
  };

  /** Eski (so'z soniga qarab bo'lingan) kitobni o'z bo'limlari (Unit/Chapter) bo'yicha qayta bo'ladi. */
  const resplit = (b) => {
    const text = b.parts.map((p) => p.text).join('\n\n');
    if (!splitByHeadings(text)) {
      alert("Bu kitobda «Unit 1, Unit 2…» yoki «Chapter 1…» kabi bo'limlar topilmadi, shuning uchun bo'linish o'zgarmadi.");
      return;
    }
    if (!confirm("Kitob o'z bo'limlari (Unit/Chapter) bo'yicha qayta bo'linadi. Shu kitobning yaratilgan darslari va «tugatilgan» belgilari o'chadi (lug'atdagi so'zlar saqlanadi). Davom etasizmi?")) return;
    const parts = splitIntoParts(text);
    setBooks((prev) => prev.map((x) => (x.id === b.id ? { ...x, parts } : x)));
    const mine = (k) => k.startsWith(b.id + ':');
    setCache((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !mine(k))));
    setDone((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !mine(k))));
    setCards((prev) => prev.map((c) => (c.lessons?.some(mine) ? { ...c, lessons: c.lessons.filter((k) => !mine(k)) } : c)));
  };

  const progress = (b) => {
    const n = Object.keys(done).filter((k) => k.startsWith(b.id + ':')).length;
    return Math.round((n / b.parts.length) * 100);
  };

  return (
    <div>
      <div className="page-head">
        <h1>Kutubxona</h1>
        <p>Kitoblaringizni shu yerga yuklang. Har bir kitob avtomatik ravishda qisqa darslarga bo'linadi.</p>
      </div>

      {error && <div className="alert err">{error}</div>}

      <div
        className={`dropzone ${drag ? 'drag' : ''}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handleFiles([...e.dataTransfer.files]); }}
      >
        <input ref={input} type="file" accept=".txt,.md,.pdf" multiple hidden onChange={(e) => handleFiles([...e.target.files])} />
        {busy ? (
          <><span className="spinner" /> <p className="muted">{status || "Kitob o'qilmoqda…"}</p>
            <p className="muted small">Skaner qilingan PDF bo'lsa, bu bir necha daqiqa olishi mumkin. Sahifani yopmang.</p>
            <button className="btn sm" onClick={(e) => { e.stopPropagation(); signal.current.cancelled = true; }}>
              ⏹ To'xtatish (o'qilgan qismini saqlash)
            </button></>
        ) : (
          <>
            <div className="big">📖</div>
            <h3>Kitob faylini shu yerga tashlang yoki bosing</h3>
            <p className="muted small">.txt, .md, .pdf (matnli) — bir nechta faylni tanlash mumkin</p>
          </>
        )}
      </div>

      <div className="stack" style={{ marginTop: 24 }}>
        {books.length === 0 ? (
          <div className="empty"><div className="big">📚</div>Hali kitob yo'q</div>
        ) : (
          books.map((b) => (
            <div key={b.id} className="card book-card">
              <div className="book-cover">{b.title[0]?.toUpperCase()}</div>
              <div className="book-main">
                <h3 style={{ marginBottom: 2 }}>
                  {b.title}{' '}
                  {bookKind(b) === 'homework' && <span className="tag orange">🏠 Uy vazifasi kitobi</span>}
                </h3>
                <div className="muted small">{b.wordCount.toLocaleString()} so'z · {b.parts.length} ta dars</div>
                <div className="row book-tools">
                  <button className="btn sm ghost" onClick={() => setBooks((prev) => prev.map((x) => (x.id === b.id ? { ...x, kind: bookKind(b) === 'homework' ? 'main' : 'homework' } : x)))}>
                    {bookKind(b) === 'homework' ? 'Asosiy kitob qilish' : '🏠 Uy vazifasi kitobi deb belgilash'}
                  </button>
                  {' · '}<button className={`btn sm ${b.ownTr ? 'primary' : 'ghost'}`} onClick={() => setBooks((prev) => prev.map((x) => (x.id === b.id ? { ...x, ownTr: !x.ownTr } : x)))}>
                    {b.ownTr ? "✓ Kitobdagi tarjimalar ishlatiladi" : "📖 Bu kitobda tarjima bosilgan"}
                  </button>
                  {b.parts.every((p) => /-dars$/.test(p.title)) && (
                    <button className="btn sm ghost" onClick={() => resplit(b)}>🔄 Unit/Chapter bo'yicha bo'lish</button>
                  )}
                </div>
                <div className="progress" style={{ marginTop: 10 }}><i style={{ width: `${progress(b)}%` }} /></div>
              </div>
              <div className="book-actions">
                <button className="btn" onClick={() => openReader(b.id, 0)}>📖 O'qish</button>
                <button className="btn primary" onClick={() => openLesson(b.id, 0)}>🎓 Dars</button>
                <button className="btn icon ghost" title="O'chirish" onClick={() => remove(b)}>🗑</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
