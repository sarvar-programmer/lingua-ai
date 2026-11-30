import { useEffect, useState } from 'react';
import {
  KIND_LABEL, PROVIDERS, clearCooldown, getCooldowns, listModels, newProvider, onAIEvent, testProvider,
} from '../lib/providers.js';

const LEVELS = [
  ['A1', "A1 — Boshlang'ich"],
  ['A2', 'A2 — Elementar'],
  ['B1', "B1 — O'rta"],
  ['B2', "B2 — O'rta-yuqori"],
  ['C1', "C1 — Ilg'or"],
];

const minsLeft = (until) => {
  const m = Math.max(1, Math.ceil((until - Date.now()) / 60000));
  return m >= 60 ? `${Math.round(m / 60)} soat` : `${m} daq.`;
};

function ProviderCard({ p, index, total, update, remove, move }) {
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [models, setModels] = useState(null);
  const [mErr, setMErr] = useState('');
  const [mBusy, setMBusy] = useState(false);
  const cd = getCooldowns()[p.id];
  const needsBase = p.type !== 'anthropic' && p.type !== 'gemini';

  const loadModels = async () => {
    setMBusy(true);
    setMErr('');
    try {
      setModels(await listModels(p));
    } catch (e) {
      setModels(null);
      setMErr(e.message);
    } finally {
      setMBusy(false);
    }
  };

  const changeType = (t) =>
    update(p.id, { type: t, name: PROVIDERS[t].label, model: PROVIDERS[t].model, baseUrl: PROVIDERS[t].baseUrl });

  const check = async () => {
    setBusy(true);
    setTest(null);
    try {
      const ms = await testProvider(p);
      setTest({ ok: true, msg: `Ulanish muvaffaqiyatli ✅ · javob ${(ms / 1000).toFixed(1)} s` });
    } catch (e) {
      setTest({ ok: false, msg: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card prov" style={{ opacity: p.enabled ? 1 : 0.6 }}>
      <div className="row spread">
        <div className="row">
          <span className="tag">#{index + 1}</span>
          <input className="prov-name" value={p.name} onChange={(e) => update(p.id, { name: e.target.value })} />
        </div>
        <div className="row">
          <button className="btn sm icon" disabled={index === 0} onClick={() => move(p.id, -1)} title="Yuqoriga">↑</button>
          <button className="btn sm icon" disabled={index === total - 1} onClick={() => move(p.id, 1)} title="Pastga">↓</button>
          <label className="switch" title="Yoqish / o'chirish">
            <input type="checkbox" checked={p.enabled} onChange={(e) => update(p.id, { enabled: e.target.checked })} />
            <span />
          </label>
          <button className="btn sm icon ghost" onClick={() => remove(p.id)} title="O'chirish">🗑</button>
        </div>
      </div>

      {cd && (
        <div className="alert err" style={{ margin: '12px 0 0' }}>
          ⏸ {KIND_LABEL[cd.kind] || 'xato'} — {minsLeft(cd.until)} dan keyin qayta uriniladi.{' '}
          <button className="btn sm" onClick={() => clearCooldown(p.id)}>Hozir qayta yoqish</button>
          <div className="small" style={{ marginTop: 4, opacity: 0.85 }}>{cd.message}</div>
        </div>
      )}

      <div className="grid cols-2" style={{ marginTop: 14 }}>
        <div className="field">
          <label>Provayder turi</label>
          <select value={p.type} onChange={(e) => changeType(e.target.value)}>
            {Object.entries(PROVIDERS).map(([id, d]) => <option key={id} value={id}>{d.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Model nomi</label>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input value={p.model} onChange={(e) => update(p.id, { model: e.target.value })} placeholder="Provayderdagi model nomi" />
            <button className="btn sm" style={{ whiteSpace: 'nowrap' }} onClick={loadModels} disabled={mBusy || !p.apiKey} title="Kalit kiritilgach, mavjud modellarni yuklaydi">
              {mBusy ? <span className="spinner" /> : '📋 Ro\'yxat'}
            </button>
          </div>
        </div>
      </div>
      {models && (
        <div className="field">
          <label>Mavjud modellar ({models.length} ta) — tanlang</label>
          <select value={models.includes(p.model) ? p.model : ''} onChange={(e) => e.target.value && update(p.id, { model: e.target.value })}>
            <option value="">— modelni tanlang —</option>
            {models.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      )}
      {mErr && <div className="alert err" style={{ marginBottom: 0 }}>{mErr}</div>}
      <div className="field">
        <label>Zaxira modellar (ixtiyoriy, vergul bilan)</label>
        <input
          value={p.fallbacks || ''}
          onChange={(e) => update(p.id, { fallbacks: e.target.value })}
          placeholder={p.type === 'gemini' ? 'masalan: gemini-3.8-flash-lite' : 'asosiy model band bo\'lsa, shular sinaladi'}
        />
        {models && (
          <select
            style={{ marginTop: 8 }}
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              const cur = (p.fallbacks || '').split(',').map((x) => x.trim()).filter(Boolean);
              if (!cur.includes(v)) update(p.id, { fallbacks: [...cur, v].join(', ') });
            }}
          >
            <option value="">+ Ro'yxatdan zaxira model qo'shish…</option>
            {models.filter((m) => m !== p.model).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        )}
        <p className="muted small" style={{ marginTop: 6 }}>
          Asosiy model band (503) yoki limiti tugagan bo'lsa, shu kalit bilan shu modellar sinab ko'riladi. Ro'yxatdan nomini oling.
        </p>
      </div>
      <div className="field">
        <label>API kalit</label>
        <input type="password" value={p.apiKey} onChange={(e) => update(p.id, { apiKey: e.target.value })} placeholder="Kalitingizni shu yerga qo'ying" autoComplete="off" />
      </div>
      {needsBase && (
        <div className="field">
          <label>Base URL</label>
          <input value={p.baseUrl} onChange={(e) => update(p.id, { baseUrl: e.target.value })} placeholder="https://api.example.com/v1" />
        </div>
      )}
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn" onClick={check} disabled={busy || !p.apiKey || !p.model}>
          {busy ? <span className="spinner" /> : 'Tekshirish'}
        </button>
        {test && <span style={{ color: test.ok ? 'var(--good)' : 'var(--bad)', fontSize: 13 }}>{test.msg}</span>}
      </div>
    </div>
  );
}

export default function Settings({ settings, setSettings, books, cards, setBooks, setCards, setCache, setDone }) {
  const [, tick] = useState(0);
  const [addType, setAddType] = useState('openai');
  const providers = settings.providers || [];
  const set = (k, v) => setSettings({ ...settings, [k]: v });

  // cooldown holatini yangilab turish
  useEffect(() => {
    const off = onAIEvent(() => tick((n) => n + 1));
    const t = setInterval(() => tick((n) => n + 1), 15000);
    return () => { off(); clearInterval(t); };
  }, []);

  const setProviders = (list) => setSettings({ ...settings, providers: list });
  const update = (id, patch) => setProviders(providers.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const remove = (id) => {
    if (confirm("Bu provayderni o'chirasizmi?")) setProviders(providers.filter((p) => p.id !== id));
  };
  const move = (id, dir) => {
    const i = providers.findIndex((p) => p.id === id);
    const j = i + dir;
    if (j < 0 || j >= providers.length) return;
    const list = [...providers];
    [list[i], list[j]] = [list[j], list[i]];
    setProviders(list);
  };
  const add = () => setProviders([...providers, newProvider(addType)]);

  const exportData = () => {
    // API kalitlar zaxira nusxaga kiritilmaydi
    const safe = { ...settings, providers: providers.map((p) => ({ ...p, apiKey: '' })) };
    const blob = new Blob([JSON.stringify({ books, cards, settings: safe }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lingua-ai-backup.json';
    a.click();
  };

  const wipe = () => {
    if (!confirm("Barcha kitoblar, darslar va kartochkalar o'chiriladi. Davom etasizmi?")) return;
    setBooks([]); setCards([]); setCache({}); setDone({});
  };

  const active = providers.filter((p) => p.enabled && p.apiKey).length;

  return (
    <div>
      <div className="page-head"><h1>Sozlamalar</h1><p>Shaxsiy ma'lumotlaringiz faqat shu brauzerda saqlanadi.</p></div>

      <div className="card">
        <h2>Profil</h2>
        <div className="grid cols-2">
          <div className="field"><label>Ismingiz</label><input value={settings.name} onChange={(e) => set('name', e.target.value)} placeholder="Masalan: Aziz" /></div>
          <div className="field">
            <label>Ingliz tili darajangiz</label>
            <select value={settings.level} onChange={(e) => set('level', e.target.value)}>
              {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="page-head" style={{ marginTop: 28 }}>
        <h2>AI provayderlar</h2>
        <p className="muted">
          Bir nechta API kalit ulang. Birining limiti tugasa yoki xato bersa, ilova so'rovni <b>avtomatik keyingisiga</b> o'tkazadi
          va dars to'xtamasdan davom etadi. Darslar, kartochkalar va suhbat sizning brauzeringizda saqlanadi, shuning uchun hech narsa yo'qolmaydi.
        </p>
      </div>

      <div className="card">
        <div className="grid cols-2">
          <div className="field">
            <label>Ishlatish tartibi</label>
            <select value={settings.strategy || 'priority'} onChange={(e) => set('strategy', e.target.value)}>
              <option value="priority">Ustuvorlik: yuqoridagidan boshlab, limit tugasa keyingisi</option>
              <option value="rotate">Navbatma-navbat: yukni hammasiga teng taqsimlash</option>
            </select>
          </div>
          <div className="field">
            <label>Provayderni kutish vaqti (sekin bo'lsa keyingisiga o'tadi)</label>
            <select value={settings.timeoutSec || 45} onChange={(e) => set('timeoutSec', Number(e.target.value))}>
              {[20, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} soniya</option>)}
            </select>
          </div>
          <div className="field">
            <label>Holat</label>
            <div style={{ paddingTop: 10 }}>
              <span className={`tag ${active ? 'teal' : 'warn'}`}>{active} ta faol provayder</span>
            </div>
          </div>
        </div>
      </div>

      <div className="stack" style={{ marginTop: 16 }}>
        {providers.length === 0 && (
          <div className="empty card"><div className="big">🔑</div>Hali provayder qo'shilmagan. Pastdan qo'shing.</div>
        )}
        {providers.map((p, i) => (
          <ProviderCard key={p.id} p={p} index={i} total={providers.length} update={update} remove={remove} move={move} />
        ))}
      </div>

      <div className="card row" style={{ marginTop: 16 }}>
        <select style={{ width: 260 }} value={addType} onChange={(e) => setAddType(e.target.value)}>
          {Object.entries(PROVIDERS).map(([id, d]) => <option key={id} value={id}>{d.label}</option>)}
        </select>
        <button className="btn primary" onClick={add}>+ Provayder qo'shish</button>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Ma'lumotlar</h2>
        <p className="muted">{books.length} ta kitob · {cards.length} ta kartochka</p>
        <div className="row">
          <button className="btn" onClick={exportData}>⬇ Zaxira nusxa (JSON, kalitlarsiz)</button>
          <button className="btn bad" onClick={wipe}>🗑 Hammasini o'chirish</button>
        </div>
      </div>

      <div className="alert info" style={{ marginTop: 16 }}>
        <b>Xavfsizlik eslatmasi:</b> API kalitlar brauzerdan to'g'ridan-to'g'ri yuboriladi. Bu shaxsiy foydalanish uchun qulay.
        Ilovani boshqalarga ochiq joylashtirsangiz, kalitlarni serverda (proxy orqali) saqlang.
      </div>
    </div>
  );
}
