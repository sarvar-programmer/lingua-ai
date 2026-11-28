import { useState } from 'react';
import { checkSpeaking, checkWriting, explainText } from '../lib/ai.js';
import { newCard } from '../lib/storage.js';
import { recognitionSupported, similarity, speak, stopSpeaking, useRecognition } from '../lib/speech.js';

/* ================= Umumiy: test ================= */
export function Quiz({ questions = [] }) {
  const [picked, setPicked] = useState({});
  const answered = Object.keys(picked).length;
  const correct = questions.filter((q, i) => picked[i] === q.answer).length;
  return (
    <div>
      {questions.map((q, i) => (
        <div className="quiz-q" key={i}>
          <b>{i + 1}. {q.q}</b>
          {q.options.map((o, j) => {
            const has = picked[i] !== undefined;
            const cls = !has ? '' : j === q.answer ? 'right' : picked[i] === j ? 'wrong' : '';
            return (
              <button key={j} className={`opt ${cls}`} disabled={has} onClick={() => setPicked({ ...picked, [i]: j })}>
                {String.fromCharCode(65 + j)}. {o}
              </button>
            );
          })}
          {picked[i] !== undefined && q.why && <div className="why">💡 {q.why}</div>}
        </div>
      ))}
      {answered === questions.length && questions.length > 0 && (
        <div className="alert ok" style={{ marginTop: 14 }}>
          Natija: <b>{correct}/{questions.length}</b> {correct === questions.length ? '— a\'lo! 🎉' : ''}
          <button className="btn sm" style={{ marginLeft: 12 }} onClick={() => setPicked({})}>Qayta</button>
        </div>
      )}
    </div>
  );
}

function ScoreCard({ result }) {
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="row" style={{ gap: 18, alignItems: 'flex-start' }}>
        <div className="score-ring" style={{ '--p': result.score }}><span>{result.score}</span></div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h3>Natija {result.level_estimate && <span className="tag">{result.level_estimate}</span>}</h3>
          <p>{result.summary_uz}</p>
        </div>
      </div>
      {(result.corrected || result.improved) && (
        <>
          <h3 style={{ marginTop: 14 }}>To'g'rilangan variant</h3>
          <div className="passage" style={{ fontSize: 16, maxHeight: 240 }}>{result.corrected || result.improved}</div>
        </>
      )}
      {result.mistakes?.length > 0 && (
        <>
          <h3 style={{ marginTop: 14 }}>Xatolar</h3>
          {result.mistakes.map((m, i) => (
            <div className="mistake" key={i}>
              <span className="w">{m.wrong}</span>
              <span className="r">{m.right}</span>
              <span className="y">{m.why_uz}</span>
            </div>
          ))}
        </>
      )}
      {result.strengths?.length > 0 && (
        <p style={{ marginTop: 12 }}><b>👍 Kuchli tomonlar:</b> {result.strengths.join(' · ')}</p>
      )}
      {result.tips?.length > 0 && (
        <ul>{result.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
      )}
    </div>
  );
}

const ListenBtn = ({ text, rate, label = 'Eshitish' }) => (
  <button className="btn sm" onClick={() => speak(text, { rate })}>🔊 {label}</button>
);

/* ================= READING ================= */
export function ReadingSection({ data, text, settings, addCards, bookTitle }) {
  const [pop, setPop] = useState(null);
  const tokens = text.split(/(\s+)/);

  const onWord = async (e, raw) => {
    const word = raw.replace(/^[^A-Za-z']+|[^A-Za-z']+$/g, '');
    if (!word) return;
    const idx = text.indexOf(raw);
    const context = text.slice(Math.max(0, idx - 150), idx + 150);
    const x = Math.min(e.clientX, window.innerWidth - 340);
    const y = Math.min(e.clientY + 14, window.innerHeight - 220);
    setPop({ word, x, y, loading: true });
    speak(word, { rate: 0.85 });
    try {
      const r = await explainText(word, context, settings.level);
      setPop({ word, x, y, ...r });
    } catch (err) {
      setPop({ word, x, y, error: err.message });
    }
  };

  return (
    <div className="stack">
      <div className="card">
        <div className="row spread" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Matn</h2>
          <div className="row">
            <ListenBtn text={text} rate={0.9} label="Butun matnni tinglash" />
            <button className="btn sm" onClick={stopSpeaking}>⏹</button>
          </div>
        </div>
        <p className="muted small">So'zni bosing — tarjimasi chiqadi va talaffuzi eshitiladi.</p>
        <div className="passage" onClick={() => setPop(null)}>
          {tokens.map((t, i) =>
            /\S/.test(t) ? (
              <span key={i} className="w" onClick={(e) => { e.stopPropagation(); onWord(e, t); }}>{t}</span>
            ) : t
          )}
        </div>
      </div>

      {pop && (
        <div className="popover" style={{ left: pop.x, top: pop.y }}>
          <div className="row spread">
            <b style={{ fontSize: 17 }}>{pop.word}</b>
            <button className="btn sm ghost" onClick={() => setPop(null)}>✕</button>
          </div>
          {pop.loading && <div className="muted"><span className="spinner" /> Tarjima qilinmoqda…</div>}
          {pop.error && <div style={{ color: 'var(--bad)' }}>{pop.error}</div>}
          {pop.uz && (
            <>
              <p style={{ margin: '6px 0' }}><b>{pop.uz}</b></p>
              <p className="muted small">{pop.explanation_uz}</p>
              <div className="example">{pop.example}<br /><span className="muted">{pop.example_uz}</span></div>
              <button
                className="btn sm primary"
                style={{ marginTop: 10 }}
                onClick={() => {
                  addCards([newCard({ word: pop.word, uz: pop.uz, example: pop.example, example_uz: pop.example_uz }, bookTitle)]);
                  setPop(null);
                }}
              >
                + Kartochkaga qo'shish
              </button>
            </>
          )}
        </div>
      )}

      <div className="card">
        <h2>📝 Qisqacha mazmuni</h2>
        <p>{data.summary_uz}</p>
        {data.key_ideas?.length > 0 && <ul>{data.key_ideas.map((k, i) => <li key={i}>{k}</li>)}</ul>}
      </div>

      {data.glossary?.length > 0 && (
        <div className="card">
          <h2>Mini-lug'at</h2>
          <div className="grid cols-2">
            {data.glossary.map((g, i) => (
              <div key={i} className="row spread" style={{ padding: '6px 0', borderBottom: '1px dashed var(--border)' }}>
                <span><b>{g.word}</b> — {g.uz}</span>
                <button className="btn sm ghost" onClick={() => speak(g.word, { rate: 0.85 })}>🔊</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card"><h2>Tushunish testi</h2><Quiz questions={data.questions} /></div>

      {data.discussion?.length > 0 && (
        <div className="card">
          <h2>💭 Muhokama savollari</h2>
          <p className="muted small">Ularga og'zaki yoki yozma javob bering — «Gapirish» va «Yozish» bo'limlari yordam beradi.</p>
          <ul>{data.discussion.map((d, i) => <li key={i}>{d}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

/* ================= VOCABULARY ================= */
export function VocabSection({ data, addCards, bookTitle, cards }) {
  const have = new Set(cards.map((c) => c.id));
  const words = data.words || [];
  const addAll = () => addCards(words.map((w) => newCard(w, bookTitle)));
  const allAdded = words.every((w) => have.has(w.word.toLowerCase().trim()));

  return (
    <div className="stack">
      <div className="card row spread">
        <div>
          <h2 style={{ margin: 0 }}>Darsning {words.length} ta asosiy so'zi</h2>
          <p className="muted small" style={{ margin: 0 }}>Har bir so'zda mnemonika (esda qolarli assotsiatsiya) bor.</p>
        </div>
        <button className="btn primary" disabled={allAdded} onClick={addAll}>
          {allAdded ? "✓ Hammasi qo'shilgan" : "+ Hammasini kartochkaga qo'shish"}
        </button>
      </div>
      <div className="grid cols-2">
        {words.map((w, i) => (
          <div key={i} className="card word-card">
            <div className="head">
              <span className="word">{w.word}</span>
              <span className="ipa">{w.ipa}</span>
              <span className="tag">{w.pos}</span>
              <button className="btn sm ghost" onClick={() => speak(w.word, { rate: 0.8 })}>🔊</button>
            </div>
            <div><b>{w.uz}</b></div>
            <div className="muted small">{w.definition}</div>
            <div className="example">{w.example}<br /><span className="muted">{w.example_uz}</span></div>
            {w.mnemonic && <div className="mnemonic"><b>💡 Eslab qolish:</b> {w.mnemonic}</div>}
            {w.family?.length > 0 && <div className="small muted">🌱 {w.family.join(' · ')}</div>}
            <button
              className="btn sm"
              disabled={have.has(w.word.toLowerCase().trim())}
              onClick={() => addCards([newCard(w, bookTitle)])}
              style={{ alignSelf: 'flex-start', marginTop: 4 }}
            >
              {have.has(w.word.toLowerCase().trim()) ? '✓ Qo\'shilgan' : '+ Kartochka'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= GRAMMAR ================= */
export function GrammarSection({ data }) {
  return (
    <div className="stack">
      <div className="card">
        <span className="tag teal">Grammatika</span>
        <h2 style={{ marginTop: 8 }}>{data.topic}</h2>
        <p style={{ whiteSpace: 'pre-wrap' }}>{data.explanation_uz}</p>
        {data.rules?.length > 0 && (
          <div className="alert info"><b>Qoidalar:</b><ul style={{ margin: '6px 0 0' }}>{data.rules.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
        )}
      </div>
      <div className="card">
        <h2>Misollar</h2>
        {data.examples?.map((e, i) => (
          <div key={i} className="example" style={{ marginBottom: 10 }}>
            <div className="row"><span>{e.en}</span><button className="btn sm ghost" onClick={() => speak(e.en)}>🔊</button></div>
            <span className="muted">{e.uz}</span>
          </div>
        ))}
      </div>
      {data.common_mistakes?.length > 0 && (
        <div className="card">
          <h2>⚠️ Odatiy xatolar</h2>
          <ul>{data.common_mistakes.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </div>
      )}
      <div className="card"><h2>Mashq</h2><Quiz questions={data.exercises} /></div>
    </div>
  );
}

/* ================= LISTENING ================= */
function Dictation({ sentences }) {
  const [i, setI] = useState(0);
  const [val, setVal] = useState('');
  const [res, setRes] = useState(null);
  const target = sentences[i];
  const check = () => setRes(similarity(target, val));
  const next = () => { setI((i + 1) % sentences.length); setVal(''); setRes(null); };
  return (
    <div>
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="tag">{i + 1}/{sentences.length}</span>
        <ListenBtn text={target} rate={0.8} label="Eshitish" />
        <ListenBtn text={target} rate={0.55} label="Sekin" />
      </div>
      <textarea style={{ minHeight: 80 }} value={val} onChange={(e) => setVal(e.target.value)} placeholder="Eshitganingizni yozing…" />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={check} disabled={!val.trim()}>Tekshirish</button>
        <button className="btn" onClick={next}>Keyingisi →</button>
      </div>
      {res && (
        <div style={{ marginTop: 12 }}>
          <b>{res.score}%</b>{' '}
          {res.words.map((w, k) => <span key={k} className={`diff-word ${w.ok ? 'ok' : 'miss'}`}>{w.w}</span>)}
        </div>
      )}
    </div>
  );
}

export function ListeningSection({ data }) {
  const [show, setShow] = useState(false);
  return (
    <div className="stack">
      <div className="card">
        <h2>🎧 Tinglang</h2>
        <p className="muted small">Avval matnni ko'rmasdan 2–3 marta tinglang, so'ng savollarga javob bering.</p>
        <div className="row">
          <button className="btn primary" onClick={() => speak(data.script, { rate: 0.9 })}>▶ Normal tezlik</button>
          <button className="btn" onClick={() => speak(data.script, { rate: 0.7 })}>🐢 Sekin</button>
          <button className="btn" onClick={stopSpeaking}>⏹ To'xtatish</button>
          <button className="btn ghost" onClick={() => setShow(!show)}>{show ? 'Matnni yashirish' : "Matnni ko'rsatish"}</button>
        </div>
        {show && <div className="passage" style={{ marginTop: 14 }}>{data.script}</div>}
      </div>
      <div className="card"><h2>Savollar</h2><Quiz questions={data.questions} /></div>
      {data.dictation?.length > 0 && (
        <div className="card"><h2>✍️ Diktant</h2><Dictation sentences={data.dictation} /></div>
      )}
    </div>
  );
}

/* ================= SPEAKING ================= */
function Shadowing({ sentences }) {
  const [i, setI] = useState(0);
  const rec = useRecognition();
  const target = sentences[i];
  const res = rec.transcript ? similarity(target, rec.transcript) : null;
  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="tag">{i + 1}/{sentences.length}</span>
        <h3 style={{ margin: 0, flex: 1, fontFamily: 'var(--serif)', fontSize: 20 }}>{target}</h3>
      </div>
      <div className="row">
        <ListenBtn text={target} rate={0.85} />
        <ListenBtn text={target} rate={0.6} label="Sekin" />
        <button className="btn" onClick={() => { setI((i + 1) % sentences.length); rec.setTranscript(''); }}>Keyingisi →</button>
      </div>
      <div className="row" style={{ marginTop: 16, gap: 16 }}>
        <button className={`mic ${rec.listening ? 'on' : ''}`} onClick={rec.listening ? rec.stop : rec.start} disabled={!recognitionSupported()}>
          {rec.listening ? '■' : '🎤'}
        </button>
        <div style={{ flex: 1 }}>
          {rec.error && <div style={{ color: 'var(--bad)' }}>{rec.error}</div>}
          {rec.transcript && <div className="muted">Siz aytdingiz: «{rec.transcript}»</div>}
          {res && (
            <div>
              <b>{res.score}%</b>{' '}
              {res.words.map((w, k) => <span key={k} className={`diff-word ${w.ok ? 'ok' : 'miss'}`}>{w.w}</span>)}
            </div>
          )}
        </div>
      </div>
      {!recognitionSupported() && <div className="alert err" style={{ marginTop: 12 }}>Nutqni tanish uchun Chrome yoki Edge kerak.</div>}
    </div>
  );
}

function SpeakingPrompt({ p, settings }) {
  const rec = useRecognition();
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showSample, setShowSample] = useState(false);

  const evaluate = async () => {
    setBusy(true); setErr('');
    try { setRes(await checkSpeaking(p.prompt, rec.transcript, settings.level)); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="card">
      <h3>🗣 {p.prompt}</h3>
      <div className="row small muted" style={{ marginBottom: 10 }}>
        {p.useful_phrases?.map((u, i) => <span key={i} className="tag teal">{u}</span>)}
      </div>
      <div className="row" style={{ gap: 16 }}>
        <button className={`mic ${rec.listening ? 'on' : ''}`} onClick={rec.listening ? rec.stop : rec.start}>
          {rec.listening ? '■' : '🎤'}
        </button>
        <div style={{ flex: 1, minWidth: 200 }}>
          {rec.listening && <span className="muted">Tinglayapman… gapiring</span>}
          {rec.transcript && <p style={{ margin: 0 }}>«{rec.transcript}»</p>}
          {rec.error && <span style={{ color: 'var(--bad)' }}>{rec.error}</span>}
        </div>
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn primary" disabled={!rec.transcript || rec.listening || busy} onClick={evaluate}>
          {busy ? <span className="spinner" /> : '✅ AI baholasin'}
        </button>
        <button className="btn" onClick={() => setShowSample(!showSample)}>Namunaviy javob</button>
      </div>
      {err && <div className="alert err" style={{ marginTop: 12 }}>{err}</div>}
      {showSample && (
        <div className="passage" style={{ marginTop: 12, fontSize: 16 }}>
          {p.sample_answer}
          <div style={{ marginTop: 8 }}><ListenBtn text={p.sample_answer} /></div>
        </div>
      )}
      {res && <ScoreCard result={res} />}
    </div>
  );
}

export function SpeakingSection({ data, settings }) {
  return (
    <div className="stack">
      <div className="card"><h2>🔁 Shadowing (takrorlash)</h2>
        <p className="muted small">Gapni tinglang → o'zingiz takrorlang → natijani ko'ring.</p>
        <Shadowing sentences={data.shadowing || []} />
      </div>
      {data.pronunciation_tips?.length > 0 && (
        <div className="card"><h2>👄 Talaffuz maslahatlari</h2><ul>{data.pronunciation_tips.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
      )}
      {data.prompts?.map((p, i) => <SpeakingPrompt key={i} p={p} settings={settings} />)}
    </div>
  );
}

/* ================= WRITING ================= */
export function WritingSection({ data, settings }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [model, setModel] = useState(false);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  const check = async () => {
    setBusy(true); setErr('');
    try { setRes(await checkWriting(data.task, text, settings.level)); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="stack">
      <div className="card">
        <span className="tag warn">Vazifa</span>
        <h2 style={{ marginTop: 8 }}>{data.task}</h2>
        <p className="muted">{data.task_uz}</p>
        {data.requirements?.length > 0 && <ul>{data.requirements.map((r, i) => <li key={i}>{r}</li>)}</ul>}
        {data.useful_phrases?.length > 0 && (
          <div className="row">{data.useful_phrases.map((u, i) => <span key={i} className="tag teal">{u}</span>)}</div>
        )}
      </div>
      <div className="card">
        <div className="row spread" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Sizning matningiz</h2>
          <span className="muted small">{words} so'z</span>
        </div>
        <textarea style={{ minHeight: 200 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Shu yerga inglizcha yozing…" />
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={words < 5 || busy} onClick={check}>
            {busy ? <><span className="spinner" /> Tekshirilmoqda…</> : '✅ AI tekshirsin'}
          </button>
          <button className="btn" onClick={() => setModel(!model)}>Namunaviy matn</button>
        </div>
        {err && <div className="alert err" style={{ marginTop: 12 }}>{err}</div>}
        {model && <div className="passage" style={{ marginTop: 12, fontSize: 16 }}>{data.model_answer}</div>}
        {res && <ScoreCard result={res} />}
      </div>
      {data.checklist?.length > 0 && (
        <div className="card"><h2>Tekshiruv ro'yxati</h2>{data.checklist.map((c, i) => (
          <label key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--text)', fontWeight: 500 }}>
            <input type="checkbox" style={{ width: 'auto' }} /> {c}
          </label>
        ))}</div>
      )}
    </div>
  );
}
