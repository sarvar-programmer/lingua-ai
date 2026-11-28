import { useState } from 'react';
import { callClaude } from '../lib/ai.js';

const LEVELS = [
  ['A1', 'A1 — Boshlang\'ich'],
  ['A2', 'A2 — Elementar'],
  ['B1', 'B1 — O\'rta'],
  ['B2', 'B2 — O\'rta-yuqori'],
  ['C1', 'C1 — Ilg\'or'],
];

export default function Settings({ settings, setSettings, books, cards, setBooks, setCards, setCache, setDone }) {
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setSettings({ ...settings, [k]: v });

  const check = async () => {
    setBusy(true);
    setTest(null);
    try {
      await callClaude({ system: 'Reply with OK.', messages: [{ role: 'user', content: 'ping' }], max_tokens: 10 });
      setTest({ ok: true, msg: "Ulanish muvaffaqiyatli! ✅" });
    } catch (e) {
      setTest({ ok: false, msg: e.message });
    } finally {
      setBusy(false);
    }
  };

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ books, cards, settings: { ...settings, apiKey: '' } }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lingua-ai-backup.json';
    a.click();
  };

  const wipe = () => {
    if (!confirm("Barcha kitoblar, darslar va kartochkalar o'chiriladi. Davom etasizmi?")) return;
    setBooks([]); setCards([]); setCache({}); setDone({});
  };

  return (
    <div>
      <div className="page-head"><h1>Sozlamalar</h1><p>Shaxsiy ma'lumotlaringiz faqat shu brauzerda saqlanadi.</p></div>
      <div className="grid cols-2">
        <div className="card">
          <h2>Profil</h2>
          <div className="field"><label>Ismingiz</label><input value={settings.name} onChange={(e) => set('name', e.target.value)} placeholder="Masalan: Aziz" /></div>
          <div className="field">
            <label>Ingliz tili darajangiz</label>
            <select value={settings.level} onChange={(e) => set('level', e.target.value)}>
              {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <p className="muted small" style={{ marginTop: 6 }}>Barcha mashqlar va tushuntirishlar shu darajaga moslab yaratiladi.</p>
          </div>
        </div>

        <div className="card">
          <h2>Claude API</h2>
          <div className="field">
            <label>API kalit</label>
            <input type="password" value={settings.apiKey} onChange={(e) => set('apiKey', e.target.value)} placeholder="sk-ant-..." autoComplete="off" />
            <p className="muted small" style={{ marginTop: 6 }}>
              Kalitni <b>console.anthropic.com</b> dan oling. U faqat brauzeringizda saqlanadi.
            </p>
          </div>
          <div className="field"><label>Model</label><input value={settings.model} onChange={(e) => set('model', e.target.value)} /></div>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn primary" onClick={check} disabled={busy || !settings.apiKey}>{busy ? <span className="spinner" /> : 'Ulanishni tekshirish'}</button>
          </div>
          {test && <div className={`alert ${test.ok ? 'ok' : 'err'}`} style={{ marginTop: 12 }}>{test.msg}</div>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Ma'lumotlar</h2>
        <p className="muted">{books.length} ta kitob · {cards.length} ta kartochka</p>
        <div className="row">
          <button className="btn" onClick={exportData}>⬇ Zaxira nusxa (JSON)</button>
          <button className="btn bad" onClick={wipe}>🗑 Hammasini o'chirish</button>
        </div>
      </div>

      <div className="alert info" style={{ marginTop: 16 }}>
        <b>Xavfsizlik eslatmasi:</b> API kalit brauzerdan to'g'ridan-to'g'ri yuboriladi. Bu shaxsiy foydalanish uchun qulay.
        Ilovani boshqalarga ochiq joylashtirsangiz, kalitni serverda (proxy orqali) saqlang.
      </div>
    </div>
  );
}
