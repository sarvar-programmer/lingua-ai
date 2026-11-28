import { useRef, useState } from 'react';
import { makeBook, readBookFile } from '../lib/books.js';

export default function Library({ books, setBooks, done, cache, setCache, setDone, openLesson }) {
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
        const text = await readBookFile(f, setStatus, signal.current);
        added.push(makeBook(f, text));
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
    setCache((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(b.id + ':'))));
    setDone((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(b.id + ':'))));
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
          <>
            <span className="spinner" />
            <p className="muted">{status || "Kitob o'qilmoqda…"}</p>
            <p className="muted small">Skaner qilingan PDF bo'lsa, bu bir necha daqiqa olishi mumkin. Sahifani yopmang.</p>
            <button className="btn sm" onClick={(e) => { e.stopPropagation(); signal.current.cancelled = true; }}>
              ⏹ To'xtatish (o'qilgan qismini saqlash)
            </button>
          </>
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
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ marginBottom: 2 }}>{b.title}</h3>
                <div className="muted small">
                  {b.wordCount.toLocaleString()} so'z · {b.parts.length} ta dars
                </div>
                <div className="progress" style={{ marginTop: 10 }}><i style={{ width: `${progress(b)}%` }} /></div>
              </div>
              <div className="row">
                <button className="btn primary" onClick={() => openLesson(b.id, 0)}>Darslarni ochish</button>
                <button className="btn icon ghost" title="O'chirish" onClick={() => remove(b)}>🗑</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
