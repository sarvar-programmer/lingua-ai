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
