import { useEffect, useRef, useState } from 'react';
import { baseSystem, callClaude } from '../lib/ai.js';
import { useIDB, useLocalStorage, newCard } from '../lib/storage.js';
import { buildDictContext, parseAddMarkers } from '../lib/lessons.js';
import { recognitionSupported, speak, useRecognition, stopSpeaking } from '../lib/speech.js';

const STARTERS = [
  'Keling, oddiy suhbat qilamiz',
  "Grammatikamni tekshir: I am agree with you",
  "Kundalik hayot haqida gapirishni o'rgat",
  'Intervyu uchun mashq qilamiz',
];

const COMMANDS = [
  "Lug'atdagi so'zlardan 10 ta test tuz",
  "Lug'atdagi so'zlar bilan 5 ta gap yoz",
  "Shu so'zlar bilan qisqa hikoya yoz",
  "Meni lug'at bo'yicha so'ra",
  "Har bir so'z uchun eslab qolish usuli ber",
  "Shu darsdan 5 ta yangi so'z top va lug'atga qo'sh",
];

export default function Tutor({ settings, book, active, books, cards, addCards, vocabSel, go }) {
  const [msgs, setMsgs] = useIDB('tutor-chat', []); // suhbat saqlanadi
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [useBook, setUseBook] = useState(false);
  const [pref, setPref] = useLocalStorage('lingua-tutor-mode', { mode: 'both' }); // text | both | voice
  const mode = pref.mode;
  const [shownText, setShownText] = useState({});
  const [useDict, setUseDict] = useState(true);
  const [recPref, setRecPref] = useLocalStorage('lingua-rec', { lang: 'en-US', auto: true }); // mikrofon tili, avto-yuborish
  const rec = useRecognition({ lang: recPref.lang, onDone: (t) => { if (recPref.auto) send(t); } });
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs, busy]);
  useEffect(() => {
    if (!rec.listening && rec.transcript) setInput(rec.transcript);
  }, [rec.listening, rec.transcript]);

  const system = () => {
    let s = baseSystem(settings.level) + `
You are now a friendly conversation partner and tutor.
- Reply mostly in simple English matching the learner's level (short: 2-4 sentences), and end with a follow-up question to keep the conversation going.
- If the learner makes mistakes, add a short section "✏️ Tuzatish:" in Uzbek showing the corrected sentence and a one-line reason. Do not over-correct.
- If the learner writes in Uzbek, answer in Uzbek and teach the English equivalent.`;
    if (mode === 'voice') s += `\nVOICE MODE: the learner only LISTENS to your reply with a text-to-speech voice. Answer in simple spoken English only (no Uzbek, no markdown, no lists, no emojis, no tables, no special symbols), short and conversational: at most 5 sentences. Spell out numbers and read exercises naturally.\n`;
    s += `
COMMAND RULES (very important):
- Treat every learner message that is an instruction (make a test, write sentences, tell a story, quiz me, give mnemonics, add words...) as a precise command. Do exactly what was asked, in the requested format and with the EXACT requested number of items. Do not add unrelated content or ask unnecessary questions first.
- Write instructions/explanations in Uzbek where the learner wrote Uzbek; keep the English exercise content in English. For tests: number the questions, give options A-D when asked for multiple choice, and put the answer key at the end.
- If the learner asks to add / save new words to the dictionary, pick useful NEW words (not already in the dictionary below), mention them with Uzbek translations in the reply, and at the very END of the reply add one marker per word exactly like: [[ADD|word|uzbek translation|short English example sentence]]. Never use the marker otherwise.`;
    const dict = useDict ? buildDictContext(cards || [], books || [], vocabSel) : { count: 0 };
    if (useDict && dict.count) {
      s += `\n\nLEARNER'S DICTIONARY (${dict.count} words from ${dict.lessons} selected lessons${dict.shown < dict.count ? `, first ${dict.shown} shown` : ''}). When a command mentions "dictionary", "my words", "lug'at" or "these words", use ONLY these words, never invent others:\n${dict.text}`;
    } else if (useDict) {
      s += `\n\nThe learner's dictionary for the selected lessons is currently EMPTY. If a command needs dictionary words, say so briefly in Uzbek and suggest finishing a lesson first.`;
    }
    if (useBook && book) {
      const part = book.parts[Math.min(active.part, book.parts.length - 1)];
      s += `\nThe learner is studying this book excerpt ("${book.title}"); use it as a topic when helpful:\n"""${part.text.slice(0, 3000)}"""`;
    }
    return s;
  };

  const dictInfo = buildDictContext(cards || [], books || [], vocabSel);

  const send = async (text) => {
    const content = (text ?? (rec.listening ? rec.transcript : input)).trim();
    if (!content || busy) return;
    if (rec.listening) rec.abort();
    const next = [...msgs, { role: 'user', content }];
    setMsgs(next);
    setInput('');
    rec.setTranscript('');
    setBusy(true);
    setError('');
    try {
      const reply = await callClaude({ system: system(), messages: next.slice(-20).map(({ role, content }) => ({ role, content })), max_tokens: 1800 });
      const { clean, words } = parseAddMarkers(reply);
      if (words.length) addCards(words.map((w) => newCard({ word: w.word, uz: w.uz, example: w.example }, 'AI ustoz')));
      setMsgs([...next, { role: 'assistant', content: clean, added: words.map((w) => w.word) }]);
      if (mode !== 'text') speak(clean.split('✏️')[0].replace(/[*_#`]/g, '').slice(0, mode === 'voice' ? 1500 : 600));
    } catch (e) {
      setError(e.message);
      setMsgs(msgs); // javob kelmadi: xabar yo'qolmasin
      setInput(content);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-head">
        <h1>AI ustoz</h1>
        <p>Yozing yoki gapiring — ustoz javob beradi va xatolaringizni muloyimlik bilan tuzatadi.</p>
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        <div className="seg" role="group" aria-label="Javob turi">
          {[['text', '📝 Matn'], ['both', '📝🔊 Matn + ovoz'], ['voice', '🔊 Faqat ovoz']].map(([id, label]) => (
            <button key={id} className={mode === id ? 'on' : ''} onClick={() => { setPref({ mode: id }); if (id === 'text') stopSpeaking(); }}>{label}</button>
          ))}
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0, color: 'var(--text)' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={useDict} onChange={(e) => setUseDict(e.target.checked)} />
          Tanlangan darslar lug'ati: <b>{dictInfo.count} ta so'z · {dictInfo.lessons} ta dars</b>
        </label>
        {book && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0, color: 'var(--text)' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={useBook} onChange={(e) => setUseBook(e.target.checked)} /> Joriy dars mavzusida
          </label>
        )}
        {recognitionSupported() && (
          <>
            <div className="seg" role="group" aria-label="Mikrofon tili">
              {[['en-US', '🎤 EN'], ['uz-UZ', '🎤 UZ'], ['ru-RU', '🎤 RU']].map(([id, label]) => (
                <button key={id} className={recPref.lang === id ? 'on' : ''} disabled={rec.listening} onClick={() => setRecPref({ ...recPref, lang: id })}>{label}</button>
              ))}
            </div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0, color: 'var(--text)' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={recPref.auto} onChange={(e) => setRecPref({ ...recPref, auto: e.target.checked })} />
              Gapirib bo'lgach o'zi yuborsin
            </label>
          </>
        )}
        {msgs.length > 0 && <button className="btn sm ghost" onClick={() => setMsgs([])}>🗑 Tozalash</button>}
      </div>

      <div className="card chat">
        <div className="chat-log">
          {msgs.length === 0 && (
            <div className="empty">
              <div className="big">💬</div>
              <p>Suhbatni boshlang. Masalan:</p>
              <div className="chips" style={{ justifyContent: 'center' }}>
                {COMMANDS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>⚡ {s}</button>)}
                {STARTERS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              {m.role === 'assistant' && mode === 'voice' && !shownText[i] ? (
                <div className="row">
                  <span>🔊 Ovozli javob</span>
                  <button className="btn sm" onClick={() => speak(m.content.replace(/[*_#`]/g, '').slice(0, 1500))}>▶ Qayta tinglash</button>
                  <button className="btn sm ghost" onClick={() => setShownText({ ...shownText, [i]: true })}>📝 Matn</button>
                </div>
              ) : m.content}
              {m.added?.length > 0 && (
                <div className="alert ok" style={{ margin: '10px 0 0' }}>
                  ✅ Lug'atga qo'shildi: {m.added.join(', ')}{' '}
                  <button className="btn sm" onClick={() => go('vocab')}>Lug'atni ochish</button>
                </div>
              )}
              {m.role === 'assistant' && (
                <div><button className="btn sm ghost" onClick={() => speak(m.content.split('✏️')[0])}>🔊</button></div>
              )}
            </div>
          ))}
          {busy && <div className="msg assistant"><span className="spinner" /></div>}
          <div ref={endRef} />
        </div>
        {(error || rec.error) && <div className="alert err">{error || rec.error}</div>}
        <div className="chat-input">
          {recognitionSupported() && (
            <button className={`mic ${rec.listening ? 'on' : ''}`} style={{ width: 48, height: 48, fontSize: 20, flex: 'none' }} onClick={rec.listening ? rec.stop : rec.start}>
              {rec.listening ? '■' : '🎤'}
            </button>
          )}
          <textarea
            value={rec.listening ? rec.transcript : input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={rec.listening ? 'Tinglayapman… gapiring' : 'Xabar yozing yoki 🎤 bosib gapiring…'}
            rows={1}
          />
          <button className="btn primary" onClick={() => send()} disabled={busy || !(rec.listening ? rec.transcript : input).trim()}>Yuborish</button>
        </div>
      </div>
    </div>
  );
}
