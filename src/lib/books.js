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

/** Matnni ~wordsPerPart so'zli darslarga bo'ladi (abzatslarni buzmasdan). */
export function splitIntoParts(text, wordsPerPart = 450) {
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
  };
}
