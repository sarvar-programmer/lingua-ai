/* Kitob faylini o'qish (.txt, .md, .pdf) va darslarga (qismlarga) bo'lish */

/** Skaner qilingan PDF: barcha sahifalar parallel OCR qilinadi. signal.cancelled = true bo'lsa, o'qilgani qaytariladi. */
async function ocrPdf(pdf, onProgress, signal) {
  const { createWorker, createScheduler } = await import('tesseract.js');
  const total = pdf.numPages;
  const nWorkers = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  const scheduler = createScheduler();
  const pages = new Array(total).fill('');
  const pending = new Set();
  let finished = 0;
  const started = Date.now();

  try {
    onProgress?.('OCR tayyorlanmoqda (til ma\'lumotlari yuklanmoqda)…');
    for (let w = 0; w < nWorkers; w++) scheduler.addWorker(await createWorker('eng'));

    for (let i = 1; i <= total; i++) {
      if (signal?.cancelled) break;
      // xotira to'lib ketmasligi uchun bir vaqtda cheklangan sahifa ishlanadi
      while (pending.size >= nWorkers * 2) await Promise.race(pending);

      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      page.cleanup();

      const job = scheduler
        .addJob('recognize', canvas)
        .then((r) => {
          pages[i - 1] = r.data.text;
        })
        .catch(() => {})
        .finally(() => {
          pending.delete(job);
          canvas.width = canvas.height = 0;
          finished++;
          const perPage = (Date.now() - started) / finished / 1000;
          const left = Math.round((perPage * (total - finished)) / 60);
          onProgress?.(`Rasmdan matn o'qilmoqda (OCR): ${finished}/${total} sahifa · taxminan ${left} daqiqa qoldi`);
        });
      pending.add(job);
    }
    await Promise.all(pending);
  } finally {
    await scheduler.terminate();
  }
  return pages.join('\n\n');
}

async function readPdf(file, onProgress, signal) {
  const pdfjs = await import('pdfjs-dist');
  // Worker fayli public/ papkasidan yuklanadi (npm install avtomatik nusxalaydi)
  pdfjs.GlobalWorkerOptions.workerSrc = `${import.meta.env.BASE_URL}pdf.worker.min.mjs`;
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;

  onProgress?.("PDF o'qilmoqda…");
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((it) => it.str).join(' '));
  }
  const text = pages.join('\n\n');
  // Matn yetarli bo'lsa — shu; aks holda skaner qilingan PDF deb OCR ishlatamiz
  if (text.replace(/\s/g, '').length >= 40 * pdf.numPages || text.replace(/\s/g, '').length > 3000) return text;
  return ocrPdf(pdf, onProgress, signal);
}

export async function readBookFile(file, onProgress, signal) {
  const ext = file.name.split('.').pop().toLowerCase();
  let text;
  if (ext === 'pdf') text = await readPdf(file, onProgress, signal);
  else if (['txt', 'md', 'text'].includes(ext)) text = await file.text();
  else throw new Error("Faqat .txt, .md va .pdf fayllar qo'llab-quvvatlanadi");
  text = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < 200) throw new Error("Fayldan matn o'qib bo'lmadi. Fayl bo'sh yoki ingliz tilida emas bo'lishi mumkin.");
  return text;
}

const HEADING_WORDS = ['Unit', 'Chapter', 'Lesson', 'Module', 'Part'];
const wc = (t) => t.split(/\s+/).filter(Boolean).length;

/** Kitobning o'z tuzilishi bo'yicha (Unit 1, Unit 2… / Chapter 1…) bo'ladi. Topilmasa null qaytaradi. */
export function splitByHeadings(text) {
  let best = null;
  for (const word of HEADING_WORDS) {
    const re = new RegExp(`(?:^|[\\s.:;!?)\\]])(${word})\\s+(\\d{1,3})(?![\\d.,]*\\d)\\b`, 'gi');
    const marks = []; // {num, start}
    let m;
    while ((m = re.exec(text))) {
      const num = Number(m[2]);
      const start = m.index + m[0].length - m[1].length - m[2].length - (m[0].match(/\s+(?=\d)/)?.[0].length || 1);
      const last = marks[marks.length - 1];
      if (!last) {
        if (num <= 2) marks.push({ num, start, label: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${num}` });
      } else if (num === last.num + 1) {
        marks.push({ num, start, label: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${num}` });
      } else if (num <= 2 && marks.length >= 2) {
        // mundarija (TOC) bo'lishi mumkin: oldingi belgilar juda qisqa bo'lsa, qayta boshlaymiz
        const lens = marks.slice(0, -1).map((x, i) => wc(text.slice(x.start, marks[i + 1].start)));
        if (lens.every((l) => l < 40)) marks.length = 0;
        if (!marks.length && num <= 2) marks.push({ num, start, label: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${num}` });
      }
    }
    if (marks.length >= 2 && (!best || marks.length > best.length)) best = marks;
  }
  if (!best) return null;
  const parts = [];
  best.forEach((mk, i) => {
    const end = i + 1 < best.length ? best[i + 1].start : text.length;
    if (i === 0) {
      const pre = text.slice(0, mk.start).trim();
      if (wc(pre) >= 200) parts.push({ title: 'Kirish', text: pre }); // kitob boshidagi muqaddima
    }
    const body = text.slice(mk.start, end).trim();
    if (!body) return;
    parts.push({ title: mk.label, text: body });
  });
  return parts.length >= 2 ? parts : null;
}

/**
 * «1A 1B 1C, 1 PRACTICAL ENGLISH, 2A 2B 2C, 1&2 REVISE AND CHECK» ko'rinishidagi (English File kabi) bo'limlar.
 * Faqat ketma-ketlikka mos sarlavhalar olinadi, shuning uchun matndagi tasodifiy «1A» lar xalaqit bermaydi.
 */
export function splitByCodes(text) {
  const re = /(?:^|[\s.:;!?)\]])(?:(\d{1,2})\s?([A-D])(?![A-Za-z0-9])|(\d{1,2})\s+(PRACTICAL\s+ENGLISH)|(\d{1,2})\s?&\s?(\d{1,2})\s+(REVISE\s*(?:AND|&)\s*CHECK))/gi;
  const marks = [];
  let m;
  const cap = (t) => t.toUpperCase();
  while ((m = re.exec(text))) {
    const lead = m[0].match(/^[\s.:;!?)\]]/) ? 1 : 0;
    const start = m.index + lead;
    let mk = null;
    if (m[1] && m[2] === m[2].toUpperCase()) mk = { kind: 'L', n: Number(m[1]), l: m[2], label: `${m[1]}${m[2]}` };
    else if (m[3] && m[4] === m[4].toUpperCase()) mk = { kind: 'P', n: Number(m[3]), label: `${m[3]} Practical English` };
    else if (m[5] && m[7] === m[7].toUpperCase()) mk = { kind: 'R', a: Number(m[5]), n: Number(m[6]), label: `${m[5]}&${m[6]} Revise and check` };
    if (!mk) continue;
    mk.start = start;
    const last = marks[marks.length - 1];
    let ok = false;
    if (!last) ok = mk.kind === 'L' && mk.n === 1 && mk.l === 'A';
    else if (mk.kind === 'L') {
      ok = (last.kind === 'L' && last.n === mk.n && mk.l.charCodeAt(0) === last.l.charCodeAt(0) + 1) ||
        (mk.l === 'A' && ((last.kind === 'L' && mk.n === last.n + 1) || (last.kind === 'P' && mk.n === last.n + 1) || (last.kind === 'R' && mk.n === last.n + 1)));
    } else if (mk.kind === 'P') ok = (last.kind === 'L') && last.n === mk.n;
    else if (mk.kind === 'R') ok = (last.kind === 'L' || last.kind === 'P') && last.n === mk.n;
    if (!ok && mk.kind === 'L' && mk.n === 1 && mk.l === 'A' && marks.length >= 2) {
      // mundarija: oldingi bo'limlar juda qisqa bo'lsa, qayta boshlaymiz
      const lens = marks.slice(0, -1).map((x, i) => wc(text.slice(x.start, marks[i + 1].start)));
      if (lens.every((l) => l < 40)) {
        marks.length = 0;
        ok = true;
      }
    }
    if (ok) marks.push(mk);
  }
  if (marks.length < 3) return null;
  const parts = [];
  marks.forEach((mk, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].start : text.length;
    const body = text.slice(mk.start, end).trim();
    if (body) parts.push({ title: mk.label, text: body });
  });
  return parts.length >= 3 ? parts : null;
}

export const bookKind = (b) => b.kind || (looksLikeHomework(b.title) ? 'homework' : 'main');

/** Kitob nomiga qarab uy vazifasi (workbook) kitobini aniqlaydi. */
export function looksLikeHomework(title) {
  return /work\s*-?\s*book|homework|home\s*work|exercise|practice\s*book|uy\s*vazifa|vazifa/i.test(title || '');
}

/** Matnni darslarga bo'ladi: avval kitobning o'z bo'limlari (Unit/Chapter…), bo'lmasa ~wordsPerPart so'zdan. */
export function splitIntoParts(text, wordsPerPart = 450) {
  const byHead = splitByHeadings(text) || splitByCodes(text);
  if (byHead) return byHead.map((p, i) => ({ id: i, title: p.title, text: p.text, words: wc(p.text) }));
  return splitBySize(text, wordsPerPart);
}

/** Matnni ~wordsPerPart so'zli darslarga bo'ladi (abzatslarni buzmasdan). */
function splitBySize(text, wordsPerPart = 450) {
  const paragraphs = text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const parts = [];
  let buf = [];
  let count = 0;
  const flush = () => {
    if (buf.length) parts.push(buf.join('\n\n'));
    buf = [];
    count = 0;
  };
  for (const p of paragraphs) {
    const n = p.split(/\s+/).length;
    if (n > wordsPerPart * 1.5) {
      // juda uzun abzats (masalan PDF) — gaplar bo'yicha bo'lamiz
      const sentences = p.match(/[^.!?]+[.!?]+["')\]]*\s*/g) || [p];
      for (const s of sentences) {
        const sn = s.split(/\s+/).length;
        if (count + sn > wordsPerPart) flush();
        buf.push(s.trim());
        count += sn;
      }
      continue;
    }
    if (count + n > wordsPerPart && count > 0) flush();
    buf.push(p);
    count += n;
  }
  flush();
  return parts.map((t, i) => ({
    id: i,
    title: `${i + 1}-dars`,
    text: t,
    words: t.split(/\s+/).length,
  }));
}

export function makeBook(file, text) {
  const title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  return {
    id: `${Date.now()}`,
    title,
    addedAt: Date.now(),
    wordCount: text.split(/\s+/).length,
    parts: splitIntoParts(text),
    kind: looksLikeHomework(title) ? 'homework' : 'main',
  };
}
