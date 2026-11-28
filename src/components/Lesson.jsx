import { useState } from 'react';
import { generateSection } from '../lib/ai.js';
import {
  GrammarSection, ListeningSection, ReadingSection, SpeakingSection, VocabSection, WritingSection,
} from './Skills.jsx';

const TABS = [
  { id: 'reading', label: "📖 O'qish" },
  { id: 'vocab', label: "🧠 Lug'at" },
  { id: 'grammar', label: '🧩 Grammatika' },
  { id: 'listening', label: '🎧 Tinglash' },
  { id: 'speaking', label: '🗣 Gapirish' },
  { id: 'writing', label: '✍️ Yozish' },
];

export default function Lesson(props) {
  const { books, book, active, setActive, cache, setCache, done, setDone, settings, cards, addCards, go } = props;
  const [tab, setTab] = useState('reading');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!books.length) {
    return (
      <div className="empty card">
        <div className="big">📚</div>
        <h2>Avval kitob yuklang</h2>
        <button className="btn primary" onClick={() => go('library')}>Kutubxonaga o'tish</button>
      </div>
    );
  }

  const current = book || books[0];
  const partIdx = Math.min(active.part, current.parts.length - 1);
  const part = current.parts[partIdx];
  const key = (section) => `${current.id}:${partIdx}:${section}`;
  const data = cache[key(tab)];
  const isDone = !!done[`${current.id}:${partIdx}`];

  const generate = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await generateSection(tab, part.text, settings.level);
      setCache((prev) => ({ ...prev, [key(tab)]: res }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const regenerate = () => {
    if (!confirm('Bu bo\'limni qaytadan yaratasizmi?')) return;
    setCache((prev) => {
      const n = { ...prev };
      delete n[key(tab)];
      return n;
    });
  };

  const select = (bookId, p) => {
    setActive({ bookId, part: p });
    setError('');
  };

  const shared = { settings, cards, addCards, bookTitle: current.title };

  return (
    <div>
      <div className="page-head">
        <div className="row spread">
          <div>
            <h1>{current.title}</h1>
            <p style={{ margin: 0 }}>{part.title} · {part.words} so'z</p>
          </div>
          {books.length > 1 && (
            <select style={{ width: 220 }} value={current.id} onChange={(e) => select(e.target.value, 0)}>
              {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
            </select>
          )}
        </div>
      </div>

      <div className="lesson-layout">
        <div className="card part-list">
          {current.parts.map((p, i) => (
            <button key={p.id} className={`part-btn ${i === partIdx ? 'active' : ''}`} onClick={() => select(current.id, i)}>
              <span>{p.title}</span>
              {done[`${current.id}:${i}`] && <span>✅</span>}
            </button>
          ))}
        </div>

        <div>
          <div className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => { setTab(t.id); setError(''); }}>
                {t.label}
              </button>
            ))}
          </div>

          {error && <div className="alert err">{error}</div>}

          {loading ? (
            <div className="card loading-box">
              <div className="spinner" />
              <div>AI «{TABS.find((t) => t.id === tab).label}» bo'limini tayyorlamoqda…</div>
              <div className="small">Bu 10–30 soniya olishi mumkin</div>
            </div>
          ) : !data ? (
            <div className="card empty">
              <div className="big">✨</div>
              <h2>Bu bo'lim hali yaratilmagan</h2>
              <p>AI shu darsning matni asosida {TABS.find((t) => t.id === tab).label.slice(2)} mashqlarini tuzadi.</p>
              <button className="btn primary" onClick={generate}>✨ Yaratish</button>
            </div>
          ) : (
            <>
              {tab === 'reading' && <ReadingSection data={data} text={part.text} {...shared} />}
              {tab === 'vocab' && <VocabSection data={data} {...shared} />}
              {tab === 'grammar' && <GrammarSection data={data} />}
              {tab === 'listening' && <ListeningSection data={data} />}
              {tab === 'speaking' && <SpeakingSection data={data} settings={settings} />}
              {tab === 'writing' && <WritingSection data={data} settings={settings} />}
              <div className="row spread" style={{ marginTop: 20 }}>
                <button className="btn ghost sm" onClick={regenerate}>🔄 Qayta yaratish</button>
                <div className="row">
                  <button
                    className={`btn ${isDone ? '' : 'good'}`}
                    onClick={() => setDone((d) => {
                      const n = { ...d };
                      const k = `${current.id}:${partIdx}`;
                      if (n[k]) delete n[k]; else n[k] = true;
                      return n;
                    })}
                  >
                    {isDone ? '↩ Tugallanmagan deb belgilash' : '✅ Darsni tugatdim'}
                  </button>
                  {partIdx < current.parts.length - 1 && (
                    <button className="btn primary" onClick={() => select(current.id, partIdx + 1)}>Keyingi dars →</button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
