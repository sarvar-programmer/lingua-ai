import { useMemo, useState } from 'react';
import { gradeCard } from '../lib/storage.js';
import { speak } from '../lib/speech.js';
import { filterCards, lessonOptions, groupByLesson, countSelectedLessons, OTHER } from '../lib/lessons.js';

const TECHNIQUES = [
  { ico: '🔁', t: 'Oraliq takrorlash (Spaced Repetition)', d: "So'zni 1, 3, 7, 16, 35 kundan keyin takrorlang. Bu ilovadagi Leitner tizimi aynan shuni qiladi: bilsangiz — keyingi qutiga, bilmasangiz — boshiga qaytadi." },
  { ico: '🎯', t: "Faol eslash (Active Recall)", d: "Javobga qarashdan oldin o'zingizdan so'rang: «Bu so'z nima edi?». Eslashga urinish o'qishdan 2–3 baravar samaraliroq." },
  { ico: '🗝️', t: "Kalit so'z usuli (Keyword Method)", d: "Inglizcha so'zga o'xshash o'zbekcha tovush toping va ikkalasini bitta yorqin tasvirga bog'lang. Masalan: «ceiling» (shift) — «siling» deb, shiftdan suv sizayotganini tasavvur qiling." },
  { ico: '📖', t: "Kontekstda o'rganish", d: "Yakka so'z emas, gap ichida yodlang. Shuning uchun har bir kartochkada kitobdan olingan misol bor." },
  { ico: '🌱', t: "So'z oilasi va kollokatsiyalar", d: "decide → decision → decisive; make a decision. Bitta so'zdan 4–5 ta so'z oling." },
  { ico: '🏰', t: "Xotira saroyi va vizualizatsiya", d: "So'zlarni tanish joylaringizga (uyingizdagi xonalarga) «joylashtiring». Tasvir qanchalik g'alati bo'lsa, shuncha yaxshi esda qoladi." },
  { ico: '🗣️', t: "Ovoz chiqarib ayting + gap tuzing", d: "So'zni eshiting, ayting va o'zingiz 1 ta gap tuzing. Eshitish + gapirish + yozish xotirani mustahkamlaydi." },
];

function Flashcards({ cards, setCards, initialMode = 'card', all = false }) {
  const due = useMemo(
    () => cards.filter((c) => all || c.due <= Date.now()).sort((a, b) => a.due - b.due),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cards.length]
  );
  const [queue, setQueue] = useState(() => due.map((c) => c.id));
  const [flipped, setFlipped] = useState(false);
  const [mode, setMode] = useState(initialMode); // card | type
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
    return <div className="card empty"><div className="big">🃏</div><h2>Bu tanlovda so'z yo'q</h2><p>Darsni tugating, kitobni o'qishda so'zni bosing yoki yuqorida boshqa darslarni tanlang.</p></div>;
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

function WordList({ cards, setCards, books, sel }) {
  const [q, setQ] = useState('');
  const list = cards.filter((c) => (c.word + c.uz).toLowerCase().includes(q.toLowerCase()));
  const groups = groupByLesson(list, books, sel);
  return (
    <div className="card">
      <input placeholder="🔍 Qidirish…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 14 }} />
      {list.length === 0 && <div className="empty">So'z topilmadi</div>}
      {groups.map((g) => (
        <div key={g.key} className="lesson-group">
          <div className="lesson-group-h">{g.key === OTHER ? '✨' : '🎓'} {g.label} <span className="tag">{g.cards.length} ta</span></div>
          {g.cards.map((c) => (
            <div key={c.id} className="row spread" style={{ padding: '10px 0', borderBottom: '1px dashed var(--border)' }}>
              <div>
                <b>{c.word}</b> <span className="muted">— {c.uz}</span>{c.book_tr && c.book_tr !== c.uz && <span className="small"> · 📖 {c.book_tr}</span>}
                {c.example && <div className="small muted">{c.example}</div>}
              </div>
              <div className="row">
                <span className="tag">Quti {c.box}</span>
                <button className="btn sm ghost" onClick={() => speak(c.word)}>🔊</button>
                <button className="btn sm ghost" onClick={() => setCards((p) => p.filter((x) => x.id !== c.id))}>🗑</button>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

const ROOMS = ['Eshik oldi', 'Mehmonxona', 'Divan', 'Oshxona', 'Muzlatkich', 'Yotoqxona', 'Karavot', 'Shkaf', 'Vannaxona', 'Balkon', 'Bog\'', 'Garaj'];

function Practice({ idx, cards, setCards }) {
  const [typed, setTyped] = useState({});
  const [shown, setShown] = useState({});
  if (!cards.length) return <div className="card empty">Bu tanlovda so'z yo'q. Yuqorida darslarni tanlang.</div>;
  if (idx === 0) return <Flashcards key={'sr' + cards.length} cards={cards} setCards={setCards} />;
  if (idx === 1) return <Flashcards key={'ar' + cards.length} cards={cards} setCards={setCards} initialMode="type" all />;
  const blank = (c) => {
    const re = new RegExp(c.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
    return (c.example || '').replace(re, '_____');
  };
  return (
    <div className="stack">
      {cards.map((c, i) => (
        <div key={c.id} className="card">
          <div className="row spread">
            <div><b style={{ fontSize: 18 }}>{c.word}</b> <span className="muted">— {c.uz}</span></div>
            <button className="btn sm ghost" onClick={() => speak(c.word, { rate: 0.8 })}>🔊</button>
          </div>
          {idx === 2 && (
            <div className="mnemonic" style={{ marginTop: 8 }}>
              <b>🗝️ Kalit tasvir:</b> {c.mnemonic || `«${c.word}» tovushiga o'xshash o'zbekcha so'zni toping va ${c.uz} bilan bitta yorqin tasvirga bog'lang.`}
            </div>
          )}
          {idx === 3 && (
            <div style={{ marginTop: 8 }}>
              {c.example ? <><div className="example">{blank(c)}<br /><span className="muted">{c.example_uz}</span></div>
                <button className="btn sm" onClick={() => setShown({ ...shown, [c.id]: !shown[c.id] })}>{shown[c.id] ? c.word : "Javobni ko'rsatish"}</button></>
                : <span className="muted small">Misol yo'q</span>}
            </div>
          )}
          {idx === 4 && (
            <div style={{ marginTop: 8 }} className="small">
              🌱 {c.family?.length ? c.family.join(' · ') : "So'z oilasi saqlanmagan: shu so'zdan 3-4 ta qarindosh so'z yozib ko'ring."}
            </div>
          )}
          {idx === 5 && (
            <div style={{ marginTop: 8 }} className="small">
              🏰 Joy: <b>{ROOMS[i % ROOMS.length]}</b> — shu yerda «{c.word}» ({c.uz}) g'alati tasvirda turganini tasavvur qiling.
            </div>
          )}
          {idx === 6 && (
            <div className="row" style={{ marginTop: 8 }}>
              <input placeholder={`«${c.word}» bilan o'zingiz gap tuzing…`} value={typed[c.id] || ''} onChange={(e) => setTyped({ ...typed, [c.id]: e.target.value })} />
              <button className="btn sm" onClick={() => typed[c.id] && speak(typed[c.id], { rate: 0.9 })}>🔊 Ayting</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function LessonPicker({ cards, books, sel, setSel }) {
  const [open, setOpen] = useState(false);
  const opts = useMemo(() => lessonOptions(cards, books), [cards, books]);
  const n = countSelectedLessons(cards, books, sel);
  const shown = filterCards(cards, sel).length;
  const isOn = (k) => sel == null || sel.includes(k);
  const toggle = (k) => {
    const cur = sel == null ? opts.map((o) => o.key) : sel;
    const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    setSel(next.length === opts.length ? null : next);
  };
  const setMany = (keys, on) => {
    const cur = sel == null ? opts.map((o) => o.key) : sel;
    const next = on ? [...new Set([...cur, ...keys])] : cur.filter((x) => !keys.includes(x));
    setSel(next.length === opts.length ? null : next);
  };
  // kitoblar bo'yicha guruhlash
  const byBook = [];
  for (const o of opts) {
    const id = o.key === OTHER ? OTHER : o.key.slice(0, o.key.lastIndexOf(':'));
    let g = byBook.find((x) => x.id === id);
    if (!g) {
      const bk = books.find((b) => b.id === id);
      g = { id, title: id === OTHER ? "Qo'shimcha so'zlar" : bk ? bk.title : "O'chirilgan kitob", items: [] };
      byBook.push(g);
    }
    g.items.push(o);
  }
  return (
    <div className="card lesson-picker">
      <div className="row spread">
        <div>
          <b>🎓 Tanlangan darslar: {n} ta</b>
          <span className="muted"> · {shown} ta so'z</span>
          <div className="small muted">{sel == null ? "Hamma darslar lug'ati ko'rsatilmoqda" : "Faqat tanlangan darslar lug'ati ko'rsatilmoqda"}</div>
        </div>
        <div className="row">
          <button className="btn sm" onClick={() => setOpen(!open)}>{open ? 'Yopish' : "Darslarni tanlash"}</button>
        </div>
      </div>
      {open && (
        <div className="stack" style={{ marginTop: 14 }}>
          <div className="row">
            <button className="btn sm" onClick={() => setSel(null)}>Hammasi</button>
            <button className="btn sm" onClick={() => setSel([])}>Hech biri</button>
          </div>
          {opts.length === 0 && <div className="muted small">Hali dars so'zlari yo'q. Darsni tugatsangiz, so'zlar shu yerga qo'shiladi.</div>}
          {byBook.map((g) => {
            const keys = g.items.map((o) => o.key);
            const all = keys.every(isOn);
            return (
              <div key={g.id}>
                <label className="check-row book-row">
                  <input type="checkbox" checked={all} onChange={() => setMany(keys, !all)} />
                  <b>{g.title}</b>
                </label>
                <div className="lesson-chips">
                  {g.items.map((o) => (
                    <label key={o.key} className={`chip ${isOn(o.key) ? 'on' : ''}`}>
                      <input type="checkbox" checked={isOn(o.key)} onChange={() => toggle(o.key)} />
                      {o.key === OTHER ? "Boshqa" : o.label.split(' · ').pop()} <small>({o.count})</small>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Vocabulary({ cards, setCards, books, vocabSel, setVocabSel }) {
  const [tab, setTab] = useState('review');
  const [tech, setTech] = useState(null);
  const sel = vocabSel;
  const visible = useMemo(() => filterCards(cards, sel), [cards, sel]);
  const dueCount = visible.filter((c) => c.due <= Date.now()).length;
  const selKey = sel == null ? 'all' : sel.join('|');
  return (
    <div>
      <div className="page-head">
        <h1>Lug'at</h1>
        <p>Tanlagan darslaringiz bo'yicha so'zlarni yodlang. Dars tugatilgan sari yangi so'zlar shu yerga qo'shilib boradi.</p>
      </div>
      <LessonPicker cards={cards} books={books} sel={sel} setSel={setVocabSel} />
      <div className="tabs">
        <button className={`tab ${tab === 'review' ? 'active' : ''}`} onClick={() => setTab('review')}>🃏 Takrorlash ({dueCount})</button>
        <button className={`tab ${tab === 'list' ? 'active' : ''}`} onClick={() => setTab('list')}>📋 Barcha so'zlar ({visible.length})</button>
        <button className={`tab ${tab === 'tech' ? 'active' : ''}`} onClick={() => setTab('tech')}>🧪 Yodlash texnikalari</button>
      </div>
      {tab === 'review' && <Flashcards key={`${selKey}:${visible.length}`} cards={visible} setCards={setCards} />}
      {tab === 'list' && <WordList cards={visible} setCards={setCards} books={books} sel={sel} />}
      {tab === 'tech' && (tech == null ? (
        <>
          <p className="muted">Texnikani tanlang — mashq shu texnikada, tanlangan darslar lug'ati ({visible.length} ta so'z) bilan ochiladi.</p>
          <div className="grid cols-2">
            {TECHNIQUES.map((t, i) => (
              <button key={i} className="card tech-card" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setTech(i)}>
                <h3><span className="ico">{t.ico}</span>{t.t}</h3>
                <p className="muted" style={{ margin: 0 }}>{t.d}</p>
                <span className="tag teal" style={{ marginTop: 10 }}>Mashq qilish →</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div>
          <div className="row spread" style={{ marginBottom: 14 }}>
            <button className="btn sm" onClick={() => setTech(null)}>← Texnikalar</button>
            <b>{TECHNIQUES[tech].ico} {TECHNIQUES[tech].t}</b>
            <span className="tag">{visible.length} ta so'z</span>
          </div>
          <p className="muted small">{TECHNIQUES[tech].d}</p>
          <Practice key={tech + ':' + selKey + ':' + visible.length} idx={tech} cards={visible} setCards={setCards} />
        </div>
      ))}
    </div>
  );
}
