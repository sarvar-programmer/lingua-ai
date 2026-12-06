/** PDF sahifalarini JPEG rasmga aylantiradi (AI ga ko'rsatish uchun). pages — 1 dan boshlanadigan raqamlar. */
export async function renderPagesJpeg(buffer, pages, maxW = 1300) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = `${import.meta.env.BASE_URL}pdf.worker.min.mjs`;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
  const out = [];
  try {
    for (const n of pages) {
      if (n < 1 || n > doc.numPages) continue;
      const pg = await doc.getPage(n);
      const base = pg.getViewport({ scale: 1 });
      const vp = pg.getViewport({ scale: Math.min(2.5, maxW / base.width) });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      out.push({ mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] });
      c.width = c.height = 0;
      pg.cleanup();
    }
  } finally {
    doc.destroy?.();
  }
  return out;
}
