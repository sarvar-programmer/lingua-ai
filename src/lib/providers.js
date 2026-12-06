/* Ko'p provayderli AI qatlami: bir nechta kalit, avtomatik almashtirish (failover). */

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

export const PROVIDERS = {
  anthropic: { label: 'Claude (Anthropic)', model: 'claude-sonnet-5-5', baseUrl: '' },
  openai: { label: 'OpenAI (ChatGPT)', model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
  gemini: { label: 'Google Gemini', model: 'gemini-3.8-flash', baseUrl: '' },
  openrouter: { label: "OpenRouter (ko'p modellar)", model: 'openai/gpt-4o-mini', baseUrl: 'https://openrouter.ai/api/v1' },
  custom: { label: 'Boshqa (OpenAI-mos API)', model: '', baseUrl: '' },
};

export const DEFAULT_SETTINGS = {
  providers: [], // [{id, type, name, apiKey, model, baseUrl, enabled}] — tartib = ustuvorlik
  strategy: 'priority', // 'priority' = tartib bo'yicha, 'rotate' = navbatma-navbat
  timeoutSec: 45, // bitta provayder javobi uchun maksimal kutish; oshsa keyingisiga o'tadi
  level: 'A2',
  name: '',
};

const uid = () => Math.random().toString(36).slice(2, 9);

export function newProvider(type = 'anthropic') {
  const d = PROVIDERS[type];
  return { id: uid(), type, name: d.label, apiKey: '', model: d.model, baseUrl: d.baseUrl, enabled: true };
}

/** Eski (bitta provayder) formatni yangisiga o'tkazadi. Takror chaqirilsa ham zarar yo'q. */
export function migrateSettings(s) {
  const base = { ...DEFAULT_SETTINGS, ...s };
  if (base.providers?.length || !base.apiKey) return base;
  const type = base.provider && PROVIDERS[base.provider] ? base.provider : 'anthropic';
  // eslint-disable-next-line no-unused-vars
  const { apiKey, provider, model, baseUrl, ...rest } = base;
  return {
    ...rest,
    providers: [
      { id: 'legacy', type, name: PROVIDERS[type].label, apiKey, model: model || PROVIDERS[type].model, baseUrl: baseUrl || PROVIDERS[type].baseUrl, enabled: true },
    ],
  };
}

export function getSettings() {
  let parsed = {};
  try {
    parsed = JSON.parse(localStorage.getItem('lingua-settings') || '{}');
  } catch {
    /* ignore */
  }
  return migrateSettings({ ...DEFAULT_SETTINGS, ...parsed });
}

/* ---------- Hodisalar (UI xabarnomalari uchun) ---------- */
const listeners = new Set();
export function onAIEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(e) {
  listeners.forEach((fn) => {
    try {
      fn(e);
    } catch {
      /* ignore */
    }
  });
}

/* ---------- Dam olish (cooldown): limit tugagan provayder vaqtincha o'tkazib yuboriladi ---------- */
const CD_KEY = 'lingua-cooldowns';

export function getCooldowns() {
  try {
    const o = JSON.parse(localStorage.getItem(CD_KEY) || '{}');
    const now = Date.now();
    return Object.fromEntries(Object.entries(o).filter(([, v]) => v.until > now));
  } catch {
    return {};
  }
}
function saveCooldowns(o) {
  try {
    localStorage.setItem(CD_KEY, JSON.stringify(o));
  } catch {
    /* ignore */
  }
  emit({ type: 'status' });
}
function setCooldown(id, ms, kind, message) {
  const o = getCooldowns();
  o[id] = { until: Date.now() + ms, kind, message: String(message).slice(0, 200) };
  saveCooldowns(o);
}
export function clearCooldown(id) {
  const o = getCooldowns();
  delete o[id];
  saveCooldowns(o);
}

export const KIND_LABEL = {
  limit: 'limit tugagan',
  auth: 'kalit yaroqsiz',
  temp: 'vaqtincha xato',
  config: 'sozlama xatosi (model nomi yoki URL?)',
};

/* ---------- Xatolarni turlarga ajratish ---------- */
class AIError extends Error {
  constructor(message, kind, cooldownMs) {
    super(message);
    this.kind = kind;
    this.cooldownMs = cooldownMs;
  }
}

function classify(status, msg, res) {
  const m = (msg || '').toLowerCase();
  const ra = Number(res?.headers?.get('retry-after'));
  const retryMs = ra > 0 ? ra * 1000 : 0;
  if (/quota|billing|credit|insufficient|usage limit|spend limit|balance/.test(m) || status === 402)
    return ['limit', Math.max(retryMs, 30 * 60e3)];
  if (status === 429) return ['limit', Math.max(retryMs, 60e3)];
  if (status === 401 || status === 403) return ['auth', 60 * 60e3];
  if (status === 400 || status === 404 || status === 422) return ['config', 5 * 60e3];
  return ['temp', Math.max(retryMs, 30e3)]; // 5xx, 408, 529 va h.k.
}

async function fetchT(url, opts, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function post(url, headers, body, timeoutMs = 45000) {
  let res;
  try {
    res = await fetchT(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }, timeoutMs);
  } catch (e) {
    if (e?.name === 'AbortError') throw new AIError(`Javob ${Math.round(timeoutMs / 1000)} soniyada kelmadi (sekin)`, 'temp', 60e3);
    throw new AIError("Tarmoq xatosi (internet yoki brauzer bloklashi/CORS)", 'temp', 30e3);
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      msg = j.error?.message || j.message || msg;
    } catch {
      /* ignore */
    }
    const [kind, ms] = classify(res.status, msg, res);
    const hint = kind === 'config' && /model/i.test(msg) ? " → Model nomi noto'g'ri. «📋 Ro'yxat» tugmasi bilan to'g'ri nomni tanlang." : '';
    throw new AIError(`(${res.status}) ${msg}${hint}`, kind, ms);
  }
  return res.json();
}

/** Base URL'ni tozalaydi: curl bo'laklari (-s \\), bo'sh joylar, /chat/completions, oxiridagi / olib tashlanadi. */
export function cleanBase(u = '') {
  let x = String(u).trim().split(/\s+/)[0] || '';
  x = x.replace(/\/chat\/completions\/?$/, '').replace(/\/models\/?$/, '').replace(/\/+$/, '');
  return x;
}

/** Xabar mazmuni: matn yoki [{type:'text',text},{type:'image',mime,data(base64)}] bo'laklari. Har provayder formatiga o'giriladi. */
const isParts = (c) => Array.isArray(c);
const toAnthropic = (c) => (isParts(c) ? c.map((x) => (x.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: x.mime, data: x.data } } : { type: 'text', text: x.text })) : c);
const toGemini = (c) => (isParts(c) ? c.map((x) => (x.type === 'image' ? { inlineData: { mimeType: x.mime, data: x.data } } : { text: x.text })) : [{ text: c }]);
const toOpenAI = (c) => (isParts(c) ? c.map((x) => (x.type === 'image' ? { type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.data}` } } : { type: 'text', text: x.text })) : c);

/** Bitta aniq provayder orqali so'rov yuboradi. */
export async function callOne(p, { system, messages, max_tokens = 4000, timeoutMs = 45000 }) {
  const { type, apiKey, model } = p;
  const send = (url, headers, body) => post(url, headers, body, timeoutMs);

  if (type === 'anthropic') {
    const data = await send(
      ANTHROPIC_URL,
      { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      { model, max_tokens, system, messages: messages.map((m) => ({ ...m, content: toAnthropic(m.content) })) }
    );
    const text = data.content?.map((b) => b.text || '').join('');
    if (!text) throw new AIError("Bo'sh javob", 'temp', 30e3);
    return text;
  }

  if (type === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const generationConfig = { maxOutputTokens: max_tokens };
    // Gemini 3+ modellarida o'ylash darajasi standart "high" (juda sekin). Tez javob uchun "low".
    const g3 = Number(/^gemini-(\d+)/.exec(model)?.[1]) >= 3;
    if (g3) generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    const body = () => ({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: toGemini(m.content) })),
      generationConfig: { ...generationConfig },
    });
    let data;
    try {
      data = await send(url, { 'x-goog-api-key': apiKey }, body());
    } catch (e) {
      // model thinkingLevel ni qabul qilmasa — usiz qayta yuboramiz
      if (g3 && e.kind === 'config' && /think/i.test(e.message)) {
        delete generationConfig.thinkingConfig;
        data = await send(url, { 'x-goog-api-key': apiKey }, body());
      } else throw e;
    }
    const text = data.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('');
    if (!text) throw new AIError("Bo'sh javob", 'temp', 30e3);
    return text;
  }

  // OpenAI va OpenAI-mos API'lar (OpenRouter, Groq, DeepSeek, Together, Ollama va h.k.)
  const base = cleanBase(p.baseUrl || PROVIDERS[type]?.baseUrl || '');
  if (!base) throw new AIError('Base URL kiritilmagan', 'config', 5 * 60e3);
  const data = await send(
    `${base}/chat/completions`,
    { authorization: `Bearer ${apiKey}` },
    {
      model,
      [type === 'openai' ? 'max_completion_tokens' : 'max_tokens']: max_tokens,
      messages: [{ role: 'system', content: system }, ...messages.map((m) => ({ ...m, content: toOpenAI(m.content) }))],
    }
  );
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new AIError("Bo'sh javob", 'temp', 30e3);
  return text;
}

async function getJSON(url, headers) {
  let res;
  try {
    res = await fetchT(url, { headers }, 20000);
  } catch {
    throw new AIError('Tarmoq xatosi yoki javob kelmadi', 'temp', 30e3);
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      msg = j.error?.message || j.message || msg;
    } catch {
      /* ignore */
    }
    throw new AIError(`(${res.status}) ${msg}`, classify(res.status, msg, res)[0], 0);
  }
  return res.json();
}

/** Provayderning o'zidan hozir mavjud model nomlarini oladi (nomlar tez eskirgani uchun). */
export async function listModels(p) {
  let ids = [];
  if (p.type === 'anthropic') {
    const d = await getJSON('https://api.anthropic.com/v1/models?limit=100', {
      'x-api-key': p.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    });
    ids = (d.data || []).map((m) => m.id);
  } else if (p.type === 'gemini') {
    const d = await getJSON('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { 'x-goog-api-key': p.apiKey });
    ids = (d.models || [])
      .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''));
  } else {
    const base = cleanBase(p.baseUrl || PROVIDERS[p.type]?.baseUrl || '');
    if (!base) throw new AIError('Base URL kiritilmagan', 'config', 0);
    const d = await getJSON(`${base}/models`, { authorization: `Bearer ${p.apiKey}` });
    ids = (d.data || d.models || []).map((m) => m.id || m.name).filter(Boolean);
  }
  ids = [...new Set(ids)].sort();
  if (!ids.length) throw new AIError("Modellar ro'yxati bo'sh qaytdi", 'config', 0);
  return ids;
}

/** Sozlamalardagi «Tekshirish» tugmasi uchun: muvaffaqiyatli bo'lsa dam olishni bekor qiladi. */
export async function testProvider(p) {
  const t0 = Date.now();
  await callOne(p, { system: 'Reply with OK.', messages: [{ role: 'user', content: 'ping' }], max_tokens: 64, timeoutMs: Math.max(30, Number(getSettings().timeoutSec) || 45) * 1000 });
  clearCooldown(p.id);
  return Date.now() - t0; // millisekund
}

/* ---------- Asosiy chaqiruv: ustuvorlik/navbat + avtomatik almashtirish ---------- */
let rr = 0;

/** Provayder + uning zaxira modellari (bir xil kalit bilan sinaladigan muqobil modellar). */
function expandEntries(p) {
  const fb = String(p.fallbacks || '')
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x && x !== p.model);
  return [
    { p, model: p.model, ckey: p.id, name: p.name },
    ...fb.map((m) => ({ p, model: m, ckey: `${p.id}#${m}`, name: `${p.name} (${m})` })),
  ];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function callClaude({ system, messages, max_tokens = 4000 }) {
  const s = getSettings();
  const all = s.providers.filter((p) => p.enabled && p.apiKey && p.model);
  if (!all.length) throw new Error("Hech qanday AI provayder ulanmagan. «Sozlamalar» bo'limida API kalit qo'shing.");

  const timeoutMs = (Number(s.timeoutSec) || 45) * 1000;
  const cd = getCooldowns();
  const groups = all.map(expandEntries);
  let usable = groups.map((g) => g.filter((e) => !cd[e.ckey])).filter((g) => g.length);
  if (s.strategy === 'rotate' && usable.length > 1) {
    const k = rr++ % usable.length;
    usable = [...usable.slice(k), ...usable.slice(0, k)];
  }
  let list = usable.flat();
  // Hammasi dam olayotgan bo'lsa ham to'xtab qolmaymiz: eng erta tugaydiganidan boshlab sinaymiz
  if (!list.length) list = groups.flat().sort((a, b) => (cd[a.ckey]?.until || 0) - (cd[b.ckey]?.until || 0));

  const failed = [];
  // Hamma xato "vaqtincha" (503, timeout) bo'lsa, 2 marta qayta uriniladi (2 s va 5 s kutib)
  for (let round = 0; round < 3; round++) {
    if (round > 0) await sleep(round === 1 ? 2000 : 5000);
    const dead = new Set(); // kaliti yaroqsiz provayderning zaxira modellari ham o'tkazib yuboriladi
    const roundFails = [];
    for (const e of list) {
      if (dead.has(e.p.id)) continue;
      try {
        const text = await callOne({ ...e.p, model: e.model }, { system, messages, max_tokens, timeoutMs });
        if (cd[e.ckey]) clearCooldown(e.ckey);
        if (failed.length && failed[0].name !== e.name) emit({ type: 'switch', from: failed[0].name, to: e.name, reason: failed[0].kind });
        emit({ type: 'status' });
        return text;
      } catch (err) {
        const kind = err.kind || 'temp';
        if (kind === 'auth') dead.add(e.p.id);
        setCooldown(e.ckey, err.cooldownMs ?? 30e3, kind, err.message);
        const f = { name: e.name, kind, message: err.message };
        roundFails.push(f);
        failed.push(f);
      }
    }
    if (!roundFails.length || roundFails.some((f) => f.kind !== 'temp')) break;
  }

  const seen = new Set();
  const lines = failed
    .filter((f) => !seen.has(f.name + f.message) && seen.add(f.name + f.message))
    .map((f) => `• ${f.name} — ${KIND_LABEL[f.kind] || f.kind}: ${f.message}`);
  const onlyTemp = failed.every((f) => f.kind === 'temp');
  let hint = '';
  if (onlyTemp) hint += "\nBu odatda vaqtincha: 1 daqiqadan keyin qayta urinib ko'ring.";
  if (all.length === 1)
    hint += "\nMaslahat: Sozlamalarda yana bitta provayder (Groq, OpenRouter) yoki «Zaxira modellar» qo'shing, shunda ilova o'zi o'tib ketadi.";
  throw new Error('Barcha provayderlar javob bermadi:\n' + lines.join('\n') + hint);
}

function parseJSON(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error("AI javobi noto'g'ri formatda.");
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("AI javobini o'qib bo'lmadi.");
  }
}

/** JSON qaytaradigan so'rov. Format buzilsa, bir marta qayta uriniladi (navbat rejimida boshqa provayder bilan). */
export async function callJSON(system, user, max_tokens = 4500, images = null) {
  let lastErr;
  for (let i = 0; i < 2; i++) {
    const text = await callClaude({
      system: system + '\nReturn ONLY one valid JSON object. No markdown fences, no commentary.',
      messages: [{ role: 'user', content: images?.length ? [{ type: 'text', text: user }, ...images.map((im) => ({ type: 'image', mime: im.mime, data: im.data }))] : user }],
      max_tokens,
    });
    try {
      return parseJSON(text);
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(lastErr.message + " Qayta urinib ko'ring.");
}
