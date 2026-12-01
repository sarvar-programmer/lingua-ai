import { useEffect, useState } from 'react';

/* ---------- IndexedDB (katta ma'lumotlar: kitoblar, darslar, kartochkalar) ---------- */
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('lingua-ai', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const q = db.transaction('kv').objectStore('kv').get(key);
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}

export async function idbSet(key, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function useIDB(key, initial) {
  const [value, setValue] = useState(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    idbGet(key)
      .then((v) => {
        if (alive && v !== undefined) setValue(v);
      })
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [key]);

  useEffect(() => {
    if (ready) idbSet(key, value).catch(() => {});
  }, [key, value, ready]);

  return [value, setValue, ready];
}

/* ---------- localStorage (kichik sozlamalar) ---------- */
export function useLocalStorage(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? { ...initial, ...JSON.parse(raw) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }, [key, value]);
  return [value, setValue];
}

/* ---------- Oraliq takrorlash (Leitner tizimi) ---------- */
const DAY = 24 * 60 * 60 * 1000;
export const INTERVALS = [0, 1 * DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY];

export function gradeCard(card, knew) {
  const box = knew ? Math.min(card.box + 1, INTERVALS.length - 1) : 0;
  return { ...card, box, due: Date.now() + INTERVALS[box], reviews: (card.reviews || 0) + 1 };
}

export function newCard(w, source, lesson) {
  return {
    id: w.word.toLowerCase().trim(),
    word: w.word,
    pos: w.pos || '',
    ipa: w.ipa || '',
    uz: w.uz || '',
    book_tr: w.book_tr || '',
    definition: w.definition || '',
    example: w.example || '',
    example_uz: w.example_uz || '',
    mnemonic: w.mnemonic || '',
    family: w.family || [],
    source: source || '',
    lessons: lesson ? [lesson.key] : [], // qaysi darslarda uchragan
    box: 0,
    due: Date.now(),
    reviews: 0,
  };
}
