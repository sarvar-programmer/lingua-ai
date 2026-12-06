import { useEffect, useState } from 'react';
import { generateSection, extractVocabFromImages } from '../lib/ai.js';
import { renderPagesJpeg } from '../lib/pdfPages.js';
import { makeLesson } from '../lib/lessons.js';
import { bookKind } from '../lib/books.js';
import { newCard, idbGet } from '../lib/storage.js';
import {
  TeacherSection, sentenceWith, GrammarSection, ListeningSection, ReadingSection, SpeakingSection, VocabSection, WritingSection,
} from './Skills.jsx';

const TABS = [
  { id: 'teacher', label: '👨‍🏫 Ustoz' },
  { id: 'reading', label: "📖 O'qish" },
  { id: 'vocab', label: "🧠 Lug'at" },
  { id: 'grammar', label: '🧩 Grammatika' },
  { id: 'listening', label: '🎧 Tinglash' },
  { id: 'speaking', label: '🗣 Gapirish' },
  { id: 'writing', label: '✍️ Yozish' },
];

export default function Lesson(props) {
  const { books, book, active, setActive, cache, setCache, done, setDone, settings, cards, addCards, go } = props;
  const [tab0, setTab] = useState('teacher');
  const [busy, setBusy] = useState({}); // cacheKey -> boshlangan vaqt
  const [errors, setErrors] = useState({}); // cacheKey -> xato matni
  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState(null);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgErr, setImgErr] = useState('');
  const [pgFrom, setPgFrom] = useState('');
  const [pgTo, setPgTo] = useState('');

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
  const homework = bookKind(current) === 'homework';
  const tab = homework && tab0 === 'teacher' ? 'grammar' : tab0;
  const data = cache[key(tab)];
  const lesson = makeLesson(current, partIdx);
  const isDone = !!done[lesson.key];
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
      const known = section === 'vocab' ? cards.map((c) => c.word).slice(0, 250) : [];
      const res = await generateSection(section, text, settings.level, { known, targets: part.targets });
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
  /** Kitobdagi tayyor tarjimalarni sahifa rasmidan o'qiydi (a..b sahifalar). */
  const extractPages = async (a, b) => {
    let buf = await idbGet('pdf:' + current.id);
      if (buf && typeof buf.arrayBuffer === 'function') buf = await buf.arrayBuffer();
      if (!buf) throw new Error("Bu kitobning asl PDF fayli saqlanmagan. «Kitob o'qish» sahifasida «📄 Asl PDF'ni biriktirish» tugmasi bilan PDF'ni biriktiring.");
      const pages = [];
      for (let n = a; n <= b; n++) pages.push(n);
      const images = await renderPagesJpeg(buf, pages);
      if (!images.length) throw new Error('Sahifa topilmadi: PDF ichida bunday raqamli sahifa yo\'q.');
      const res = await extractVocabFromImages(images, settings.level, { title: `${current.title} · ${part.title}` });
      setCache((prev) => ({ ...prev, [key('vocab')]: res }));
      return res;
  };
  const readFromPages = async () => {
    setImgErr('');
    const a = Number(pgFrom || part.pageFrom);
    const b = Number(pgTo || (part.pageFrom ? part.pageFrom + 1 : a));
    if (!a || !b || b < a || b - a > 5) {
      setImgErr("Sahifa raqamlarini to'g'ri kiriting (ko'pi bilan 6 ta sahifa).");
      return;
    }
    setImgBusy(true);
    try {
      await extractPages(a, b);
    } catch (e) {
      setImgErr(e.message);
    } finally {
      setImgBusy(false);
    }
  };
  const runAll = () => missing.forEach((t) => run(t.id));

  const regenerate = () => {
    if (!confirm("Bu bo'limni qaytadan yaratasizmi?")) return;
    setCache((prev) => {
      const n = { ...prev };
      delete n[key(tab)];
      return n;
    });
  };

  const select = (bookId, p) => {
    setActive({ bookId, part: p });
    setNotice(null);
  };

  /** Darsni tugatganda shu darsning yangi so'zlari lug'atga qo'shiladi (kerak bo'lsa so'z ro'yxati avval yaratiladi). */
  const finishLesson = async () => {
    setDone((d) => ({ ...d, [lesson.key]: true }));
    const items = [];
    const own = !!current.ownTr; // kitobda tarjima bosilgan: faqat kitobdagi tarjimalar olinadi, AI tarjima qilmaydi
    const t = own ? null : cache[key('teacher')];
    (t?.segments || []).forEach((sg) =>
      (sg.words || []).filter((w) => w.word && w.uz).forEach((w) =>
        items.push(newCard({ word: w.word, pos: w.pos, uz: w.uz, example: sentenceWith(sg.en, w.word) }, current.title, lesson))));
    let v = cache[key('vocab')];
    if (!v && own) {
      if (part.pageFrom) {
        setNotice({ type: 'info', text: "Kitobdagi lug'at sahifadan o'qilmoqda…" });
        try { v = await extractPages(part.pageFrom, part.pageFrom + 1); } catch (e) { setNotice({ type: 'info', text: `Kitobdagi lug'atni o'qib bo'lmadi: ${e.message.split('\n')[0]}` }); }
      }
      if (!v) {
        setNotice({ type: 'info', text: "Dars tugadi, lekin kitobdagi lug'at hali o'qilmagan. «Lug'at» bo'limida sahifa raqamlarini yozib «📷 Sahifadan o'qish» ni bosing." });
        return;
      }
    } else if (!v) {
      setNotice({ type: 'info', text: "Dars so'zlari tayyorlanmoqda…" });
      try {
        const known = [...cards.map((c) => c.word), ...items.map((c) => c.word)].slice(0, 250);
        v = await generateSection('vocab', part.text, settings.level, { known, targets: part.targets });
        setCache((prev) => ({ ...prev, [key('vocab')]: v }));
      } catch (e) {
        /* ustoz so'zlari bilan davom etamiz */
      }
    }
    (v?.words || []).forEach((w) => w?.word && items.push(newCard(w, current.title, lesson)));
    if (items.length) addCards(items);
    const total = new Set(items.map((c) => c.id)).size;
    setNotice({ type: 'ok', text: `✅ Dars tugadi. ${total} ta so'z «Lug'at» bo'limiga qo'shildi (${lesson.label}).` });
  };

  const shared = { settings, cards, addCards, bookTitle: current.title, lesson };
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
            <span className="lesson-badge" style={{ '--h': ([...part.title].reduce((a, c) => a + c.charCodeAt(0), 0) * 37) % 360 }}>{part.title}</span>
            {homework && <span className="tag orange" style={{ marginLeft: 8 }}>🏠 Uy vazifasi</span>}
            <p style={{ margin: 0 }}>{part.title} · {part.words} so'z · <button className="btn sm ghost" onClick={() => go('reader')}>📖 Kitob sifatida o'qish</button></p>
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
          {homework && (
            <div className="alert info">🏠 Bu uy vazifasi kitobi: mashqlar (Grammatika, Yozish) birinchi turadi. O'z mashqlaringizni shu bo'limlarda bajaring.</div>
          )}
          <div className="tabs">
            {(homework ? ['grammar', 'writing', 'reading', 'vocab', 'listening', 'speaking', 'teacher'].map((id) => TABS.find((t) => t.id === id)) : TABS).map((t) => (
              <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
                {t.label}
                {busy[key(t.id)] ? ' ⏳' : cache[key(t.id)] ? ' ✓' : ''}
              </button>
            ))}
          </div>

          {notice && (
            <div className={`alert ${notice.type === 'ok' ? 'ok' : 'info'} row spread`}>
              <span>{notice.text}</span>
              {notice.type === 'ok' && <button className="btn sm" onClick={() => go('vocab')}>🧠 Lug'atni ochish</button>}
            </div>
          )}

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

          {tab === 'vocab' && current.ownTr && (
            <div className="card" style={{ marginBottom: 14 }}>
              <h3 style={{ marginTop: 0 }}>📷 Kitobdagi lug'atni sahifadan aynan olish</h3>
              <p className="muted small">
                Kitobda so'zlarning o'zbekcha tarjimasi (1, 2 yoki 3 ta) bosilgan bo'lsa, AI shu sahifalarni rasm sifatida ko'rib, tarjimalarni
                kitobdagidek o'zgartirmasdan oladi. Rasm ko'ra oladigan model kerak (Gemini, Claude, GPT-4o…).
              </p>
              <div className="row">
                <span className="small">Sahifalar:</span>
                <input type="number" min="1" style={{ width: 80 }} placeholder={part.pageFrom ? String(part.pageFrom) : '—'} value={pgFrom} onChange={(e) => setPgFrom(e.target.value)} />
                <span>–</span>
                <input type="number" min="1" style={{ width: 80 }} placeholder={part.pageFrom ? String(part.pageFrom + 1) : '—'} value={pgTo} onChange={(e) => setPgTo(e.target.value)} />
                <button className="btn primary" disabled={imgBusy} onClick={readFromPages}>{imgBusy ? 'O\'qilmoqda…' : "📷 Sahifadan o'qish"}</button>
              </div>
              {!part.pageFrom && !pgFrom && <p className="small muted" style={{ marginBottom: 0 }}>Bu darsning sahifasi noma'lum: «Kitob o'qish» → PDF rejimida dars qaysi sahifadan boshlanishini ko'ring va raqamlarini shu yerga yozing.</p>}
              {imgBusy && <div className="row" style={{ marginTop: 8 }}><span className="spinner" /> Sahifalar rasmga olinmoqda va o'qilmoqda…</div>}
              {imgErr && <div className="alert err" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{imgErr}</div>}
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
              <p>{tab === 'vocab' && current.ownTr ? "Bu kitobda tarjimalar bosilgan: yuqoridagi «📷 Sahifadan o'qish» tugmasi kitobdagi tarjimalarni aynan oladi." : `AI shu darsning matni asosida ${tabLabel.slice(2)} mashqlarini tuzadi.`}</p>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className={`btn ${tab === 'vocab' && current.ownTr ? '' : 'primary'}`} onClick={() => run(tab)}>{tab === 'vocab' && current.ownTr ? 'Oddiy (AI tarjimasi) bilan yaratish' : '✨ Yaratish'}</button>
                {missing.length > 1 && <button className="btn" onClick={runAll}>⚡ Hammasini yaratish</button>}
              </div>
            </div>
          ) : (
            <>
              {tab === 'teacher' && <TeacherSection data={data} {...shared} onFinish={finishLesson} isDone={isDone} go={go} />}
              {tab === 'reading' && <ReadingSection data={data} text={part.text} {...shared} />}
              {tab === 'vocab' && <VocabSection data={data} {...shared} />}
              {tab === 'grammar' && <GrammarSection data={data} />}
              {tab === 'listening' && <ListeningSection data={data} />}
              {tab === 'speaking' && <SpeakingSection data={data} settings={settings} />}
              {tab === 'writing' && <WritingSection data={data} settings={settings} />}
              <div className="row spread" style={{ marginTop: 20 }}>
                <button className="btn ghost sm" onClick={regenerate}>🔄 Qayta yaratish</button>
                <div className="row">
                  {(tab !== 'teacher' || isDone) && <button
                    className={`btn ${isDone ? '' : 'good'}`}
                    onClick={() => (isDone
                      ? setDone((d) => { const n = { ...d }; delete n[lesson.key]; return n; })
                      : finishLesson())}
                  >
                    {isDone ? '↩ Tugallanmagan deb belgilash' : '✅ Darsni tugatdim'}
                  </button>}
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
