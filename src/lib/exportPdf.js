/* Qidiriladigan PDF: asl PDF (rasmlar, matn, hamma narsa) o'zgarmaydi, ustiga OCR matni ko'rinmas qatlam sifatida qo'shiladi.
   Natija Chrome, Adobe Reader va boshqa dasturlarda belgilanadi, nusxalanadi va Ctrl+F bilan qidiriladi. */

/** Helvetica (standart shrift) qo'llamaydigan belgilarni soddalashtiradi (’ → ', ﬁ → fi, é → e); qolganini tashlaydi. */
function clean(t, allowed) {
  let out = '';
  for (const ch of t.normalize('NFKD')) {
    const cp = ch.codePointAt(0);
    if (allowed.has(cp)) out += ch;
    else if (ch === '\u2019' || ch === '\u2018') out += "'";
    else if (ch === '\u201C' || ch === '\u201D') out += '"';
    else if (ch === '\u2013' || ch === '\u2014') out += '-';
  }
  return out;
}

/**
 * buffer — asl PDF (ArrayBuffer), layers — OCR qatlamlari (sahifa → [[matn, x0, y0, x1, y1], ...], koordinatalar 0..1).
 * OCR qatlami bo'lmasa, asl fayl o'zgarishsiz qaytariladi. Qaytaradi: Uint8Array.
 */
export async function exportSearchablePdf(buffer, layers) {
  if (!layers?.some((l) => l && l.length)) return new Uint8Array(buffer.slice(0));
  const { PDFDocument, StandardFonts, degrees } = await import('pdf-lib');
  const doc = await PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const allowed = new Set(font.getCharacterSet());

  doc.getPages().forEach((page, i) => {
    const words = layers[i];
    if (!words?.length) return;
    const cb = page.getCropBox();
    const angle = ((Math.round(page.getRotation().angle) % 360) + 360) % 360;
    const swap = angle === 90 || angle === 270;

    for (const [t, x0, y0, x1, y1] of words) {
      const text = clean(t, allowed);
      if (!text) continue;
      // ko'rinadigan (aylantirilgan) sahifadagi kasr koordinatalardan PDF koordinatalariga: so'zning chap-pastki nuqtasi
      let X;
      let Y;
      if (angle === 0) { X = cb.x + x0 * cb.width; Y = cb.y + cb.height - y1 * cb.height; }
      else if (angle === 90) { X = cb.x + y1 * cb.width; Y = cb.y + x0 * cb.height; }
      else if (angle === 180) { X = cb.x + cb.width - x0 * cb.width; Y = cb.y + y1 * cb.height; }
      else { X = cb.x + cb.width - y1 * cb.width; Y = cb.y + cb.height - x0 * cb.height; }
      const along = (x1 - x0) * (swap ? cb.height : cb.width);
      const across = (y1 - y0) * (swap ? cb.width : cb.height);
      const w1 = font.widthOfTextAtSize(text, 1) || 1;
      const size = Math.max(1, Math.min(along / w1, across * 1.3));
      page.drawText(text, { x: X, y: Y, size, font, opacity: 0, rotate: degrees(angle) });
    }
  });
  return doc.save();
}
