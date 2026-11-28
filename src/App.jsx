import { useMemo, useState } from 'react';
import { DEFAULT_SETTINGS } from './lib/ai.js';
import { useIDB, useLocalStorage } from './lib/storage.js';
import Dashboard from './components/Dashboard.jsx';
import Library from './components/Library.jsx';
import Lesson from './components/Lesson.jsx';
import Vocabulary from './components/Vocabulary.jsx';
import Tutor from './components/Tutor.jsx';
import Settings from './components/Settings.jsx';

const NAV = [
  { id: 'home', label: 'Bosh sahifa', ico: '🏠' },
  { id: 'library', label: 'Kutubxona', ico: '📚' },
  { id: 'lesson', label: 'Darslar', ico: '🎓' },
  { id: 'vocab', label: "Lug'at", ico: '🧠' },
  { id: 'tutor', label: 'AI ustoz', ico: '💬' },
  { id: 'settings', label: 'Sozlamalar', ico: '⚙️' },
];

export default function App() {
  const [page, setPage] = useState('home');
  const [settings, setSettings] = useLocalStorage('lingua-settings', DEFAULT_SETTINGS);
  const [books, setBooks, booksReady] = useIDB('books', []);
  const [cache, setCache] = useIDB('lesson-cache', {}); // `${bookId}:${part}:${section}` -> JSON
  const [done, setDone] = useIDB('lesson-done', {}); // `${bookId}:${part}` -> true
  const [cards, setCards] = useIDB('cards', []);
  const [active, setActive] = useLocalStorage('lingua-active', { bookId: null, part: 0 });

  const dueCount = useMemo(() => cards.filter((c) => c.due <= Date.now()).length, [cards]);
  const book = books.find((b) => b.id === active.bookId) || null;

  const openLesson = (bookId, part = 0) => {
    setActive({ bookId, part });
    setPage('lesson');
  };

  const addCards = (newOnes) => {
    setCards((prev) => {
      const ids = new Set(prev.map((c) => c.id));
      return [...prev, ...newOnes.filter((c) => !ids.has(c.id))];
    });
  };

  const common = { settings, books, setBooks, cache, setCache, done, setDone, cards, setCards, addCards, active, setActive, book };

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
            {page === 'home' && <Dashboard {...common} dueCount={dueCount} go={setPage} openLesson={openLesson} />}
            {page === 'library' && <Library {...common} openLesson={openLesson} go={setPage} />}
            {page === 'lesson' && <Lesson {...common} go={setPage} />}
            {page === 'vocab' && <Vocabulary {...common} />}
            {page === 'tutor' && <Tutor {...common} />}
            {page === 'settings' && <Settings {...common} />}
          </>
        )}
      </main>
    </div>
  );
}
