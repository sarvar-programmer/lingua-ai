import { useEffect, useState } from 'react';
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
  const [busy, setBusy] = useState({}); // cacheKey -> boshlangan vaqt
  const [errors, setErrors] = useState({}); // cacheKey -> xato matni
  const [now, setNow] = useState(Date.now());

  // sekundomer (faqat yaratish davom etayotganda)
  const anyBusy = Object.keys(busy).length > 0;
  useEffect(() => {
    if (!anyBusy) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [anyBusy]);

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
  const missing = TABS.filter((t) => !cache[key(t.id)] && !busy[key(t.id)]);

  /** Bitta bo'limni yaratadi. Bir nechtasi bir vaqtda ishlashi mumkin. */
  const run = async (section) => {
    const k = key(section);
    const text = part.text;
    setBusy((b) => (b[k] ? b : { ...b, [k]: Date.now() }));
    setErrors((e) => {
      const n = { ...e };
      delete n[k];
      return n;
    });
    try {
      const res = await generateSection(section, text, settings.level);
      setCache((prev) => ({ ...prev, [k]: res }));
    } catch (e) {
      setErrors((x) => ({ ...x, [k]: e.message }));
    } finally {
      setBusy((b) => {
        const n = { ...b };
        delete n[k];
        return n;
      });
    }
  };

  /** Hamma yetishmayotgan bo'limlarni parallel yaratadi: kutish vaqti = eng sekin bo'lim. */
  const runAll = () => missing.forEach((t) => run(t.id));

  const regenerate = () => {
    if (!confirm("Bu bo'limni qaytadan yaratasizmi?")) return;
    setCache((prev) => {
      const n = { ...prev };
      delete n[key(tab)];
      return n;
    });
  };

  const select = (bookId, p) => setActive({ bookId, part: p });

  const shared = { settings, cards, addCards, bookTitle: current.title };
  const k = key(tab);
  const loading = !!busy[k];
  const error = errors[k];
  const elapsed = loading ? Math.max(0, Math.round((now - busy[k]) / 1000)) : 0;
  const tabLabel = TABS.find((t) => t.id === tab).label;
  const busyCount = TABS.filter((t) => busy[key(t.id)]).length;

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
              <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
                {t.label}
                {busy[key(t.id)] ? ' ⏳' : cache[key(t.id)] ? ' ✓' : ''}
              </button>
            ))}
          </div>

          {missing.length > 1 && !busyCount && (
            <div className="alert info row spread">
              <span>⚡ Hamma {missing.length} ta bo'limni bir vaqtda yarating: har birini alohida kutish shart emas.</span>
              <button className="btn sm primary" onClick={runAll}>⚡ Hammasini yaratish</button>
            </div>
          )}
          {busyCount > 0 && (
            <div className="alert info">
              ⏳ {busyCount} ta bo'lim yaratilmoqda. Tayyor bo'lganlari ✓ belgisi bilan chiqadi, kutayotganda boshqa bo'limni ochishingiz mumkin.
            </div>
          )}

          {error && (
            <div className="alert err">
              {error}{' '}
              <button className="btn sm" onClick={() => run(tab)}>Qayta urinish</button>
            </div>
          )}

          {loading ? (
            <div className="card loading-box">
              <div className="spinner" />
              <div>AI «{tabLabel}» bo'limini tayyorlamoqda…</div>
              <div className="small">{elapsed} soniya o'tdi{elapsed > 25 ? ' · sekin provayder bo\'lsa, ilova o\'zi keyingisiga o\'tadi' : ''}</div>
            </div>
          ) : !data ? (
            <div className="card empty">
              <div className="big">✨</div>
              <h2>Bu bo'lim hali yaratilmagan</h2>
              <p>AI shu darsning matni asosida {tabLabel.slice(2)} mashqlarini tuzadi.</p>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className="btn primary" onClick={() => run(tab)}>✨ Yaratish</button>
                {missing.length > 1 && <button className="btn" onClick={runAll}>⚡ Hammasini yaratish</button>}
              </div>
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
                      const dk = `${current.id}:${partIdx}`;
                      if (n[dk]) delete n[dk]; else n[dk] = true;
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
