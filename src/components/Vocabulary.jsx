import { useMemo, useState } from 'react';
import { gradeCard } from '../lib/storage.js';
import { speak } from '../lib/speech.js';

const TECHNIQUES = [
  { ico: '🔁', t: 'Oraliq takrorlash (Spaced Repetition)', d: "So'zni 1, 3, 7, 16, 35 kundan keyin takrorlang. Bu ilovadagi Leitner tizimi aynan shuni qiladi: bilsangiz — keyingi qutiga, bilmasangiz — boshiga qaytadi." },
  { ico: '🎯', t: "Faol eslash (Active Recall)", d: "Javobga qarashdan oldin o'zingizdan so'rang: «Bu so'z nima edi?». Eslashga urinish o'qishdan 2–3 baravar samaraliroq." },
  { ico: '🗝️', t: "Kalit so'z usuli (Keyword Method)", d: "Inglizcha so'zga o'xshash o'zbekcha tovush toping va ikkalasini bitta yorqin tasvirga bog'lang. Masalan: «ceiling» (shift) — «siling» deb, shiftdan suv sizayotganini tasavvur qiling." },
  { ico: '📖', t: "Kontekstda o'rganish", d: "Yakka so'z emas, gap ichida yodlang. Shuning uchun har bir kartochkada kitobdan olingan misol bor." },
  { ico: '🌱', t: "So'z oilasi va kollokatsiyalar", d: "decide → decision → decisive; make a decision. Bitta so'zdan 4–5 ta so'z oling." },
  { ico: '🏰', t: "Xotira saroyi va vizualizatsiya", d: "So'zlarni tanish joylaringizga (uyingizdagi xonalarga) «joylashtiring». Tasvir qanchalik g'alati bo'lsa, shuncha yaxshi esda qoladi." },
  { ico: '🗣️', t: "Ovoz chiqarib ayting + gap tuzing", d: "So'zni eshiting, ayting va o'zingiz 1 ta gap tuzing. Eshitish + gapirish + yozish xotirani mustahkamlaydi." },
];

function Flashcards({ cards, setCards }) {
  const due = useMemo(
    () => cards.filter((c) => c.due <= Date.now()).sort((a, b) => a.due - b.due),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards.length]
  );
  const [queue, setQueue] = useState(() => due.map((c) => c.id));
  const [flipped, setFlipped] = useState(false);
  const [mode, setMode] = useState('card'); // card | type
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState(null);
  const [stats, setStats] = useState({ knew: 0, missed: 0 });

  const card = cards.find((c) => c.id === queue[0]);

  const grade = (knew) => {
    setCards((prev) => prev.map((c) => (c.id === card.id ? gradeCard(c, knew) : c)));
    setStats((s) => ({ knew: s.knew + (knew ? 1 : 0), missed: s.missed + (knew ? 0 : 1) }));
    // bilmagan so'z navbat oxiriga o'tadi va yana ko'rsatiladi
    setQueue((q) => (knew ? q.slice(1) : [...q.slice(1), q[0]]));
    setFlipped(false);
    setTyped('');
    setChecked(null);
    if (knew) speak(card.word, { rate: 0.85 });
  };

  if (!cards.length) {
    return <div className="card empty"><div className="big">🃏</div><h2>Kartochkalar yo'q</h2><p>«Darslar → Lug'at» bo'limidan so'z qo'shing yoki o'qish paytida so'zni bosing.</p></div>;
  }
  if (!card) {
    return (
      <div className="card empty">
        <div className="big">🎉</div>
        <h2>Bugungi takrorlash tugadi!</h2>
        <p>Bilgan: <b>{stats.knew}</b> · Takrorlash kerak: <b>{stats.missed}</b></p>
        <p className="muted">Keyingi so'zlar vaqti kelganda shu yerda paydo bo'ladi.</p>
      </div>
    );
  }

  const checkTyped = () => {
    const ok = typed.trim().toLowerCase() === card.word.toLowerCase();
    setChecked(ok);
    setFlipped(true);
  };

  return (
    <div>
      <div className="row spread" style={{ marginBottom: 14 }}>
        <div className="row">
          <button className={`btn sm ${mode === 'card' ? 'primary' : ''}`} onClick={() => { setMode('card'); setFlipped(false); setChecked(null); }}>🃏 Karta</button>
          <button className={`btn sm ${mode === 'type' ? 'primary' : ''}`} onClick={() => { setMode('type'); setFlipped(false); setChecked(null); }}>⌨️ Yozib eslash</button>
        </div>
        <span className="tag">Qoldi: {queue.length}</span>
      </div>

      <div className="flash-wrap">
        <div className={`flash ${flipped ? 'flipped' : ''}`} onClick={() => mode === 'card' && setFlipped(!flipped)}>
          <div className="face">
            {mode === 'card' ? (
              <>
                <span className="tag">{card.pos}</span>
                <div className="big-word">{card.word}</div>
                <div className="muted">{card.ipa}</div>
                <button className="btn sm" onClick={(e) => { e.stopPropagation(); speak(card.word, { rate: 0.8 }); }}>🔊 Eshitish</button>
                <div className="muted small" style={{ marginTop: 14 }}>Bosib aylantiring</div>
              </>
            ) : (
              <>
                <span className="tag teal">O'zbekcha → Inglizcha</span>
                <div className="big-word" style={{ fontSize: 34 }}>{card.uz}</div>
                <div className="muted small">{card.definition}</div>
              </>
            )}
          </div>
          <div className="face back">
            {mode === 'type' && checked !== null && (
              <div className={`alert ${checked ? 'ok' : 'err'}`}>{checked ? "✓ To'g'ri!" : `✗ Siz yozdingiz: ${typed || '—'}`}</div>
            )}
            <div className="row spread"><b style={{ fontSize: 24, fontFamily: 'var(--serif)' }}>{card.word}</b><span className="muted">{card.ipa}</span></div>
            <div><b>{card.uz}</b></div>
            <div className="muted small">{card.definition}</div>
            {card.example && <div className="example">{card.example}<br /><span className="muted">{card.example_uz}</span></div>}
            {card.mnemonic && <div className="mnemonic"><b>💡</b> {card.mnemonic}</div>}
          </div>
        </div>
      </div>

      <div className="boxes">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= card.box ? 'on' : ''} />)}</div>

      {mode === 'type' && !flipped && (
        <div className="row" style={{ maxWidth: 560, margin: '0 auto' }}>
          <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && checkTyped()} placeholder="Inglizcha so'zni yozing…" />
          <button className="btn primary" onClick={checkTyped}>Tekshirish</button>
        </div>
      )}

      {flipped && (
        <div className="row" style={{ justifyContent: 'center', gap: 14 }}>
          <button className="btn bad" onClick={() => grade(false)}>😕 Bilmadim</button>
          <button className="btn good" onClick={() => grade(true)}>😎 Bildim</button>
        </div>
      )}
    </div>
  );
}

function WordList({ cards, setCards }) {
  const [q, setQ] = useState('');
  const list = cards.filter((c) => (c.word + c.uz).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="card">
      <input placeholder="🔍 Qidirish…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 14 }} />
      {list.length === 0 && <div className="empty">So'z topilmadi</div>}
      {list.map((c) => (
        <div key={c.id} className="row spread" style={{ padding: '10px 0', borderBottom: '1px dashed var(--border)' }}>
          <div>
            <b>{c.word}</b> <span className="muted">— {c.uz}</span>
            <div className="small muted">{c.source}</div>
          </div>
          <div className="row">
            <span className="tag">Quti {c.box}</span>
            <button className="btn sm ghost" onClick={() => speak(c.word)}>🔊</button>
            <button className="btn sm ghost" onClick={() => setCards((p) => p.filter((x) => x.id !== c.id))}>🗑</button>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Vocabulary({ cards, setCards }) {
  const [tab, setTab] = useState('review');
  const dueCount = cards.filter((c) => c.due <= Date.now()).length;
  return (
    <div>
      <div className="page-head">
        <h1>Lug'at</h1>
        <p>Ilmiy asoslangan usullar bilan so'zlarni uzoq muddatga yodlang.</p>
      </div>
      <div className="tabs">
        <button className={`tab ${tab === 'review' ? 'active' : ''}`} onClick={() => setTab('review')}>🃏 Takrorlash ({dueCount})</button>
        <button className={`tab ${tab === 'list' ? 'active' : ''}`} onClick={() => setTab('list')}>📋 Barcha so'zlar ({cards.length})</button>
        <button className={`tab ${tab === 'tech' ? 'active' : ''}`} onClick={() => setTab('tech')}>🧪 Yodlash texnikalari</button>
      </div>
      {tab === 'review' && <Flashcards key={cards.length} cards={cards} setCards={setCards} />}
      {tab === 'list' && <WordList cards={cards} setCards={setCards} />}
      {tab === 'tech' && (
        <div className="grid cols-2">
          {TECHNIQUES.map((t, i) => (
            <div key={i} className="card tech-card">
              <h3><span className="ico">{t.ico}</span>{t.t}</h3>
              <p className="muted" style={{ margin: 0 }}>{t.d}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
