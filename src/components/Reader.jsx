import { useEffect, useMemo, useRef, useState } from 'react';
import { explainText } from '../lib/ai.js';
import { makeLesson } from '../lib/lessons.js';
import { newCard } from '../lib/storage.js';
import { speak, stopSpeaking } from '../lib/speech.js';
import { useLocalStorage } from '../lib/storage.js';

const SIZES = [15, 17, 19, 22];

export default function Reader({ books, settings, cards, addCards, active, setActive, openLesson, go }) {
  const [pos, setPos] = useLocalStorage('lingua-reader', { bookId: null, part: 0, size: 1 });
  const book = books.find((b) => b.id === (pos.bookId || active.bookId)) || books[0];
  const [pop, setPop] = useState(null); // { word, sentence, loading, data, error }
  const topRef = useRef(null);

  const partIdx = book ? Math.min(pos.part, book.parts.length - 1) : 0;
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

  const set = (patch) => setPos({ ...pos, bookId: book.id, part: partIdx, ...patch });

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
            <button className="btn sm" disabled={(pos.size ?? 1) <= 0} onClick={() => set({ size: (pos.size ?? 1) - 1 })}>A−</button>
            <button className="btn sm" disabled={(pos.size ?? 1) >= SIZES.length - 1} onClick={() => set({ size: (pos.size ?? 1) + 1 })}>A+</button>
          </div>
        </div>
      </div>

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
