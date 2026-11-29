import { useEffect, useRef, useState } from 'react';
import { baseSystem, callClaude } from '../lib/ai.js';
import { useIDB } from '../lib/storage.js';
import { recognitionSupported, speak, useRecognition } from '../lib/speech.js';

const STARTERS = [
  'Keling, oddiy suhbat qilamiz',
  "Grammatikamni tekshir: I am agree with you",
  "Kundalik hayot haqida gapirishni o'rgat",
  'Intervyu uchun mashq qilamiz',
];

export default function Tutor({ settings, book, active }) {
  const [msgs, setMsgs] = useIDB('tutor-chat', []); // suhbat saqlanadi
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [useBook, setUseBook] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const rec = useRecognition();
  const endRef = useRef(null);

  useEffect(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), [msgs, busy]);
  useEffect(() => {
    if (!rec.listening && rec.transcript) setInput(rec.transcript);
  }, [rec.listening, rec.transcript]);

  const system = () => {
    let s = baseSystem(settings.level) + `
You are now a friendly conversation partner and tutor.
- Reply mostly in simple English matching the learner's level (short: 2-4 sentences), and end with a follow-up question to keep the conversation going.
- If the learner makes mistakes, add a short section "✏️ Tuzatish:" in Uzbek showing the corrected sentence and a one-line reason. Do not over-correct.
- If the learner writes in Uzbek, answer in Uzbek and teach the English equivalent.`;
    if (useBook && book) {
      const part = book.parts[Math.min(active.part, book.parts.length - 1)];
      s += `\nThe learner is studying this book excerpt ("${book.title}"); use it as a topic when helpful:\n"""${part.text.slice(0, 3000)}"""`;
    }
    return s;
  };

  const send = async (text) => {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    const next = [...msgs, { role: 'user', content }];
    setMsgs(next);
    setInput('');
    rec.setTranscript('');
    setBusy(true);
    setError('');
    try {
      const reply = await callClaude({ system: system(), messages: next.slice(-20), max_tokens: 900 });
      setMsgs([...next, { role: 'assistant', content: reply }]);
      if (autoSpeak) speak(reply.split('✏️')[0].slice(0, 600));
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
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0, color: 'var(--text)' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} /> Javobni ovoz bilan o'qish
        </label>
        {book && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0, color: 'var(--text)' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={useBook} onChange={(e) => setUseBook(e.target.checked)} /> Joriy dars mavzusida
          </label>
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
                {STARTERS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              {m.content}
              {m.role === 'assistant' && (
                <div><button className="btn sm ghost" onClick={() => speak(m.content.split('✏️')[0])}>🔊</button></div>
              )}
            </div>
          ))}
          {busy && <div className="msg assistant"><span className="spinner" /></div>}
          <div ref={endRef} />
        </div>
        {error && <div className="alert err">{error}</div>}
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
            placeholder="Xabar yozing… (Enter — yuborish)"
            rows={1}
          />
          <button className="btn primary" onClick={() => send()} disabled={busy || !input.trim()}>Yuborish</button>
        </div>
      </div>
    </div>
  );
}
