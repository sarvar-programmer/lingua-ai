import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS, migrateSettings, onAIEvent, KIND_LABEL } from './lib/providers.js';
import { useIDB, useLocalStorage } from './lib/storage.js';
import { mergeCards } from './lib/lessons.js';
import Dashboard from './components/Dashboard.jsx';
import Library from './components/Library.jsx';
import Lesson from './components/Lesson.jsx';
import Vocabulary from './components/Vocabulary.jsx';
import Reader from './components/Reader.jsx';
import Tutor from './components/Tutor.jsx';
import Settings from './components/Settings.jsx';

const NAV = [
  { id: 'home', label: 'Bosh sahifa', ico: '🏠' },
  { id: 'library', label: 'Kutubxona', ico: '📚' },
  { id: 'reader', label: "Kitob o'qish", ico: '📖' },
  { id: 'lesson', label: 'Darslar', ico: '🎓' },
  { id: 'vocab', label: "Lug'at", ico: '🧠' },
  { id: 'tutor', label: 'AI ustoz', ico: '💬' },
  { id: 'settings', label: 'Sozlamalar', ico: '⚙️' },
];

export default function App() {
  const [page, setPage] = useState('home');
  const [settings, setSettings] = useLocalStorage('lingua-settings', DEFAULT_SETTINGS);
  const [toast, setToast] = useState(null);

  // eski (bitta kalitli) sozlamalarni yangi formatga o'tkazish
  useEffect(() => {
    if (!settings.providers?.length && settings.apiKey) setSettings(migrateSettings(settings));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // provayder almashganda xabar ko'rsatish
  useEffect(() => {
    let timer;
    const off = onAIEvent((e) => {
      if (e.type !== 'switch') return;
      setToast(e);
      clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 9000);
    });
    return () => { off(); clearTimeout(timer); };
  }, []);

  const [books, setBooks, booksReady] = useIDB('books', []);
  const [cache, setCache] = useIDB('lesson-cache', {}); // `${bookId}:${part}:${section}` -> JSON
  const [done, setDone] = useIDB('lesson-done', {}); // `${bookId}:${part}` -> true
  const [cards, setCards] = useIDB('cards', []);
  const [active, setActive] = useLocalStorage('lingua-active', { bookId: null, part: 0 });

  const [vocabSelRaw, setVocabSelRaw] = useLocalStorage('lingua-vocab-sel', { sel: null });
  const vocabSel = vocabSelRaw.sel ?? null;
  const setVocabSel = (sel) => setVocabSelRaw({ sel });
  const openReader = (bookId, part = 0) => {
    try { localStorage.setItem('lingua-reader', JSON.stringify({ bookId, part, size: 1 })); } catch { /* ignore */ }
    setActive({ bookId, part });
    setPage('reader');
  };

  const dueCount = useMemo(() => cards.filter((c) => c.due <= Date.now()).length, [cards]);
  const book = books.find((b) => b.id === active.bookId) || null;

  const openLesson = (bookId, part = 0) => {
    setActive({ bookId, part });
    setPage('lesson');
  };

  const addCards = (newOnes) => {
    setCards((prev) => mergeCards(prev, newOnes));
  };

  const common = { settings, setSettings, books, setBooks, cache, setCache, done, setDone, cards, setCards, addCards, active, setActive, book, vocabSel, setVocabSel, openLesson, openReader, go: setPage };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">L</div>
          <div>
            <b>Lingua AI</b>
            <small>Kitoblar orqali ingliz tili</small>
          </div>
        </div>
        {NAV.map((n) => (
          <button key={n.id} className={`nav-item ${page === n.id ? 'active' : ''}`} onClick={() => setPage(n.id)}>
            <span className="ico">{n.ico}</span>
            {n.label}
            {n.id === 'vocab' && dueCount > 0 && <span className="badge">{dueCount}</span>}
          </button>
        ))}
        <div className="sidebar-foot">
          Daraja: <b>{settings.level}</b>
          <br />
          Kartochkalar: <b>{cards.length}</b>
        </div>
      </aside>

      <main className="main">
        {!booksReady ? (
          <div className="loading-box">
            <div className="spinner" />
            <div>Yuklanmoqda…</div>
          </div>
        ) : (
          <>
            {page === 'home' && <Dashboard {...common} dueCount={dueCount} />}
            {page === 'library' && <Library {...common} />}
            {page === 'reader' && <Reader key={active.bookId + ':' + active.part} {...common} />}
            {page === 'lesson' && <Lesson {...common} />}
            {page === 'vocab' && <Vocabulary {...common} />}
            {page === 'tutor' && <Tutor {...common} />}
            {page === 'settings' && <Settings {...common} />}
          </>
        )}
      </main>

      {toast && (
        <div className="toast" onClick={() => setToast(null)}>
          <b>🔄 {toast.from}</b> — {KIND_LABEL[toast.reason] || 'xato'}.<br />
          <b>{toast.to}</b> ga o'tildi, dars davom etmoqda.
        </div>
      )}
    </div>
  );
}
