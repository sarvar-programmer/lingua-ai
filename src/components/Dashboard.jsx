export default function Dashboard({ settings, books, cards, done, dueCount, go, openLesson, active }) {
  const totalParts = books.reduce((s, b) => s + b.parts.length, 0);
  const doneCount = Object.keys(done).length;
  const mastered = cards.filter((c) => c.box >= 4).length;
  const lastBook = books.find((b) => b.id === active.bookId) || books[0];
  const hasKey = (settings.providers || []).some((p) => p.enabled && p.apiKey);

  return (
    <div className="stack">
      <div className="hero">
        <h1>Salom{settings.name ? `, ${settings.name}` : ''}! 👋</h1>
        <p>
          Kitoblaringizni yuklang — AI ularni darslarga aylantiradi: lug'at, grammatika, o'qish, tinglash, gapirish va
          yozish mashqlari bilan.
        </p>
        <div className="row" style={{ marginTop: 18 }}>
          {lastBook ? (
            <button className="btn" onClick={() => openLesson(lastBook.id, lastBook.id === active.bookId ? active.part : 0)}>
              ▶ Darsni davom ettirish
            </button>
          ) : (
            <button className="btn" onClick={() => go('library')}>
              📚 Birinchi kitobni yuklash
            </button>
          )}
          {dueCount > 0 && (
            <button className="btn outline" onClick={() => go('vocab')}>
              🧠 {dueCount} ta so'zni takrorlash
            </button>
          )}
        </div>
      </div>

      {!hasKey && (
        <div className="alert info" style={{ marginTop: 16 }}>
          Boshlashdan oldin <b>Sozlamalar</b> bo'limida AI provayder (API kalit) qo'shing.{' '}
          <button className="btn sm" onClick={() => go('settings')}>
            Sozlamalarga o'tish
          </button>
        </div>
      )}

      <div className="grid cols-4" style={{ marginTop: 16 }}>
        <div className="card stat"><b>{books.length}</b><span>Kitoblar</span></div>
        <div className="card stat"><b>{doneCount}/{totalParts}</b><span>Tugatilgan darslar</span></div>
        <div className="card stat"><b>{cards.length}</b><span>Lug'at kartochkalari</span></div>
        <div className="card stat"><b>{mastered}</b><span>Yodlab olingan</span></div>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Qanday ishlaydi?</h2>
          <ol className="steps">
            <li><div><b>Kitob yuklang</b><br /><span className="muted small">.txt, .md yoki matnli .pdf</span></div></li>
            <li><div><b>Dars tanlang</b><br /><span className="muted small">Kitob avtomatik qisqa darslarga bo'linadi</span></div></li>
            <li><div><b>6 ta ko'nikmani mashq qiling</b><br /><span className="muted small">O'qish, lug'at, grammatika, tinglash, gapirish, yozish</span></div></li>
            <li><div><b>Har kuni takrorlang</b><br /><span className="muted small">Oraliq takrorlash tizimi so'zlarni esda saqlatadi</span></div></li>
          </ol>
        </div>
        <div className="card">
          <h2>Bugungi reja</h2>
          <div className="stack">
            <div className="row spread">
              <span>🧠 Takrorlash uchun so'zlar</span>
              <span className="tag">{dueCount}</span>
            </div>
            <div className="row spread">
              <span>🎓 Yangi dars</span>
              <span className="tag teal">{lastBook ? 'Tayyor' : 'Kitob yo\'q'}</span>
            </div>
            <div className="row spread">
              <span>💬 Ustoz bilan suhbat (10 daqiqa)</span>
              <button className="btn sm" onClick={() => go('tutor')}>Boshlash</button>
            </div>
            <p className="muted small" style={{ marginTop: 10 }}>
              Maslahat: kuniga 20–30 daqiqa, har kuni — haftada bir marta 3 soatdan ko'ra samaraliroq.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
