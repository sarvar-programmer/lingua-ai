/* Darslar, lug'at kartalari va tanlov bilan ishlash uchun yordamchi funksiyalar (React'siz, sinash oson). */

export const OTHER = '__other'; // darsga bog'lanmagan so'zlar (AI ustoz, qo'lda qo'shilganlar)

export const lessonKey = (bookId, part) => `${bookId}:${part}`;

export function makeLesson(book, part) {
  return { key: lessonKey(book.id, part), bookId: book.id, part, label: `${book.title} · ${part + 1}-dars` };
}

/** Kalit bo'yicha dars nomi. Kitob o'chirilgan bo'lsa ham xato bermaydi. */
export function labelOf(key, books) {
  if (key === OTHER) return "Qo'shimcha so'zlar (AI ustoz va boshqalar)";
  const i = key.lastIndexOf(':');
  const bookId = key.slice(0, i);
  const part = Number(key.slice(i + 1));
  const b = books.find((x) => x.id === bookId);
  return b ? `${b.title} · ${part + 1}-dars` : `O'chirilgan kitob · ${part + 1}-dars`;
}

function orderOf(key, books) {
  if (key === OTHER) return [1e9, 0];
  const i = key.lastIndexOf(':');
  const bi = books.findIndex((x) => x.id === key.slice(0, i));
  return [bi < 0 ? 1e8 : bi, Number(key.slice(i + 1))];
}
const byOrder = (books) => (a, b) => {
  const [a1, a2] = orderOf(a, books);
  const [b1, b2] = orderOf(b, books);
  return a1 - b1 || a2 - b2;
};

/** Yangi kartalarni qo'shadi. So'z oldin bor bo'lsa, unga yangi dars biriktiriladi; o'rganish natijalari saqlanadi. */
export function mergeCards(prev, incoming) {
  const out = [...prev];
  const idx = new Map(out.map((c, i) => [c.id, i]));
  for (const n of incoming) {
    if (!n?.id) continue;
    if (!idx.has(n.id)) {
      idx.set(n.id, out.length);
      out.push({ ...n, lessons: [...new Set(n.lessons || [])] });
      continue;
    }
    const i = idx.get(n.id);
    const old = out[i];
    const merged = { ...old, lessons: [...new Set([...(old.lessons || []), ...(n.lessons || [])])] };
    for (const f of ['pos', 'ipa', 'uz', 'definition', 'example', 'example_uz', 'mnemonic']) {
      if (!old[f] && n[f]) merged[f] = n[f];
    }
    if (!old.family?.length && n.family?.length) merged.family = n.family;
    out[i] = merged;
  }
  return out;
}

/** sel === null -> hamma darslar; aks holda tanlangan kalitlar massivi. */
export function inSelection(card, sel) {
  if (sel == null) return true;
  const ls = card.lessons || [];
  if (!ls.length) return sel.includes(OTHER);
  return ls.some((k) => sel.includes(k));
}
export const filterCards = (cards, sel) => cards.filter((c) => inSelection(c, sel));

/** Lug'atda so'zi bor darslar ro'yxati (tanlash paneli uchun). */
export function lessonOptions(cards, books) {
  const counts = new Map();
  for (const c of cards) {
    const ls = c.lessons?.length ? c.lessons : [OTHER];
    for (const k of ls) counts.set(k, (counts.get(k) || 0) + 1);
  }
  return [...counts.keys()].sort(byOrder(books)).map((key) => ({ key, label: labelOf(key, books), count: counts.get(key) }));
}

/** Kartalarni darslar bo'yicha guruhlaydi. Bir nechta darsda uchragan so'z tanlangan birinchi darsda ko'rinadi. */
export function groupByLesson(cards, books, sel = null) {
  const groups = new Map();
  for (const c of cards) {
    const own = c.lessons?.length ? c.lessons : [OTHER];
    const keys = own.filter((k) => sel == null || sel.includes(k));
    const key = (keys.length ? keys : own).slice().sort(byOrder(books))[0];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  return [...groups.keys()].sort(byOrder(books)).map((key) => ({ key, label: labelOf(key, books), cards: groups.get(key) }));
}

/** Jami nechta dars tanlangani (sel === null bo'lsa, so'zi bor hamma darslar). */
export function countSelectedLessons(cards, books, sel) {
  const opts = lessonOptions(cards, books);
  return sel == null ? opts.length : opts.filter((o) => sel.includes(o.key)).length;
}

/** AI ustozga beriladigan lug'at konteksti. */
export function buildDictContext(cards, books, sel, cap = 160) {
  const visible = filterCards(cards, sel);
  if (!visible.length) return { text: '', count: 0, shown: 0, lessons: 0 };
  const groups = groupByLesson(visible, books, sel);
  let used = 0;
  const lines = [];
  for (const g of groups) {
    if (used >= cap) break;
    const take = g.cards.slice(0, cap - used);
    used += take.length;
    lines.push(`${g.label}: ` + take.map((c) => `${c.word}${c.pos ? ` (${c.pos})` : ''} — ${c.uz || '?'}`).join('; '));
  }
  return { text: lines.join('\n'), count: visible.length, shown: used, lessons: groups.length };
}

/** AI javobidagi [[ADD|word|uz|example]] belgilarini ajratib oladi. */
const ADD_RE = /\[\[ADD\|([^|\]]+)\|([^|\]]*)(?:\|([^\]]*))?\]\]/g;
export function parseAddMarkers(text) {
  const seen = new Set();
  const words = [];
  const clean = String(text)
    .replace(ADD_RE, (_, w, uz, ex) => {
      const word = w.trim();
      if (word && !seen.has(word.toLowerCase())) {
        seen.add(word.toLowerCase());
        words.push({ word, uz: (uz || '').trim(), example: (ex || '').trim() });
      }
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { clean, words };
}

/** Matnni ketma-ket qismlarga (taxminan target so'z) bo'ladi: ustoz har birini alohida tushuntiradi. */
export function splitSegments(text, target = 75, max = 8) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean.match(/[^.!?]+[.!?]+["'”’)\]]*\s*|[^.!?]+$/g) || [clean];
  const total = clean.split(' ').length;
  const goal = Math.max(target, Math.ceil(total / max));
  const segs = [];
  let buf = [];
  let n = 0;
  for (const s of sentences) {
    const w = s.trim().split(' ').length;
    if (n > 0 && n + w > goal * 1.25) {
      segs.push(buf.join(' ').trim());
      buf = [];
      n = 0;
    }
    buf.push(s.trim());
    n += w;
  }
  if (buf.length) segs.push(buf.join(' ').trim());
  return segs.filter(Boolean);
}
