import { useCallback, useEffect, useRef, useState } from 'react';

let voiceCache = null;
function pickVoice() {
  const voices = window.speechSynthesis?.getVoices() || [];
  if (!voices.length) return null;
  if (voiceCache && voices.includes(voiceCache)) return voiceCache;
  const en = voices.filter((v) => v.lang.startsWith('en'));
  voiceCache =
    en.find((v) => /natural|neural|google us|samantha|aria|jenny/i.test(v.name)) ||
    en.find((v) => v.lang === 'en-US') ||
    en[0] ||
    null;
  return voiceCache;
}

export function speak(text, { rate = 0.95, onend } = {}) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = rate;
  const v = pickVoice();
  if (v) u.voice = v;
  if (onend) u.onend = onend;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  window.speechSynthesis?.cancel();
}

export const speechSupported = () => 'speechSynthesis' in window;
export const recognitionSupported = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);

/** Mikrofon orqali ingliz tilidagi nutqni matnga aylantiradi. */
export function useRecognition() {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const recRef = useRef(null);

  useEffect(() => () => recRef.current?.abort(), []);

  const start = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setError("Brauzeringiz nutqni tanishni qo'llamaydi. Chrome yoki Edge'dan foydalaning.");
      return;
    }
    setError('');
    setTranscript('');
    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript + ' ';
      setTranscript(t.trim());
    };
    rec.onerror = (e) => {
      setError(e.error === 'not-allowed' ? "Mikrofonga ruxsat berilmagan." : `Xato: ${e.error}`);
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }, []);

  const stop = useCallback(() => {
    recRef.current?.stop();
    setListening(false);
  }, []);

  return { listening, transcript, error, start, stop, setTranscript };
}

/** Talaffuz o'xshashligi: aytilgan va kutilgan so'zlarni taqqoslaydi (0-100). */
export function similarity(target, spoken) {
  const norm = (s) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9'\s]/g, '')
      .split(/\s+/)
      .filter(Boolean);
  const t = norm(target);
  const s = new Set(norm(spoken));
  if (!t.length) return { score: 0, words: [] };
  const words = t.map((w) => ({ w, ok: s.has(w) }));
  const score = Math.round((words.filter((x) => x.ok).length / t.length) * 100);
  return { score, words };
}
import { useCallback, useEffect, useRef, useState } from 'react';

let voiceCache = null;
function pickVoice() {
  const voices = window.speechSynthesis?.getVoices() || [];
  if (!voices.length) return null;
  if (voiceCache && voices.includes(voiceCache)) return voiceCache;
  const en = voices.filter((v) => v.lang.startsWith('en'));
  voiceCache =
    en.find((v) => /natural|neural|google us|samantha|aria|jenny/i.test(v.name)) ||
    en.find((v) => v.lang === 'en-US') ||
    en[0] ||
    null;
  return voiceCache;
}

export function speak(text, { rate = 0.95, onend } = {}) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = rate;
  const v = pickVoice();
  if (v) u.voice = v;
  if (onend) u.onend = onend;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  window.speechSynthesis?.cancel();
}

export const speechSupported = () => 'speechSynthesis' in window;
export const recognitionSupported = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);

const REC_ERRORS = {
  'not-allowed': "Mikrofonga ruxsat berilmagan. Brauzer manzil satridagi 🔒 belgisi orqali ruxsat bering (sayt https:// yoki localhost bo'lishi kerak).",
  'service-not-allowed': "Mikrofonga ruxsat berilmagan. Brauzer manzil satridagi 🔒 belgisi orqali ruxsat bering.",
  'no-speech': 'Ovoz eshitilmadi. Mikrofonni bosib, aniqroq gapiring.',
  'audio-capture': 'Mikrofon topilmadi. Mikrofon ulanganini tekshiring.',
  network: "Nutqni tanish uchun internet kerak (Chrome ovozni Google serveriga yuboradi).",
  'language-not-supported': "Bu til brauzeringizda qo'llanmaydi. Boshqa tilni tanlang (EN).",
};

/**
 * Mikrofon orqali nutqni matnga aylantiradi.
 * lang — nutq tili ('en-US', 'uz-UZ', 'ru-RU'); onDone(matn) — gapirish tugagach (to'xtatilganda yoki jimlikdan keyin) chaqiriladi.
 */
export function useRecognition({ lang = 'en-US', onDone } = {}) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const recRef = useRef(null);
  const textRef = useRef('');
  const aliveRef = useRef(true);
  const doneRef = useRef(onDone);
  const langRef = useRef(lang);
  doneRef.current = onDone;
  langRef.current = lang;

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      recRef.current?.abort();
    };
  }, []);

  const start = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setError("Brauzeringiz nutqni tanishni qo'llamaydi. Chrome yoki Edge'dan foydalaning.");
      return;
    }
    stopSpeaking(); // ustozning ovozi mikrofonga tushib qolmasin
    setError('');
    setTranscript('');
    textRef.current = '';
    const rec = new SR();
    rec.lang = langRef.current;
    rec.interimResults = true;
    // telefonlarda continuous rejimi matnni takrorlab yuboradi — u yerda jimlikdan keyin o'zi to'xtaydi
    rec.continuous = !/Android|iPhone|iPad/i.test(navigator.userAgent);
    let failed = false;
    rec.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript + ' ';
      textRef.current = t.trim();
      setTranscript(t.trim());
    };
    rec.onerror = (e) => {
      if (e.error === 'aborted') return;
      if (e.error !== 'no-speech') failed = true;
      setError(REC_ERRORS[e.error] || `Xato: ${e.error}`);
    };
    rec.onend = () => {
      if (recRef.current === rec) recRef.current = null;
      const t = textRef.current;
      textRef.current = '';
      if (!aliveRef.current) return;
      setListening(false);
      if (t && !failed) doneRef.current?.(t);
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch (e) {
      setError(`Xato: ${e.message || e}`);
    }
  }, []);

  /** Gapirishni tugatadi: oxirgi so'zlar ham olinadi, so'ng onDone chaqiriladi. */
  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  /** Bekor qiladi: onDone chaqirilmaydi. */
  const abort = useCallback(() => {
    textRef.current = '';
    recRef.current?.abort();
    setListening(false);
  }, []);

  return { listening, transcript, error, start, stop, abort, setTranscript };
}

/** Talaffuz o'xshashligi: aytilgan va kutilgan so'zlarni taqqoslaydi (0-100). */
export function similarity(target, spoken) {
  const norm = (s) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9'\s]/g, '')
      .split(/\s+/)
      .filter(Boolean);
  const t = norm(target);
  const s = new Set(norm(spoken));
  if (!t.length) return { score: 0, words: [] };
  const words = t.map((w) => ({ w, ok: s.has(w) }));
  const score = Math.round((words.filter((x) => x.ok).length / t.length) * 100);
  return { score, words };
}
