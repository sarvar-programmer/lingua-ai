# Lingua AI — kitoblar orqali ingliz tilini o'rganish

Vite + React ilovasi. Kitob yuklaysiz → AI uni darslarga aylantiradi.

## Ishga tushirish

```bash
npm install
npm run dev
```

So'ng brauzerda (Chrome yoki Edge tavsiya etiladi — mikrofon uchun) `http://localhost:5173` ni oching va
**Sozlamalar** bo'limida Claude API kalitini kiriting (https://console.anthropic.com).

## Imkoniyatlar

- **Kutubxona** — .txt, .md, matnli .pdf yuklash; kitob avtomatik ~450 so'zli darslarga bo'linadi
- **Darslar** (har bir dars uchun AI yaratadi):
  - O'qish — bosiladigan so'zlar (tarjima + talaffuz), mazmun, test, muhokama
  - Lug'at — 10 ta so'z, IPA, misol, mnemonika (kalit so'z usuli), so'z oilasi
  - Grammatika — kitobdagi misollar asosida qoida, odatiy xatolar, 6 ta mashq
  - Tinglash — TTS bilan matn, sekin rejim, savollar, diktant
  - Gapirish — shadowing, mikrofon orqali baholash, AI fikr-mulohaza
  - Yozish — vazifa, AI tekshiruvi (xatolar, to'g'rilangan variant, ball)
- **Lug'at mashqi** — Leitner oraliq takrorlash, karta va yozib eslash rejimlari, yodlash texnikalari
- **AI ustoz** — yozma/og'zaki suhbat, xatolarni tuzatish, joriy dars mavzusida

## Muhim

- Ma'lumotlar (kitoblar, darslar, kartochkalar) brauzerning IndexedDB'ida saqlanadi.
- API kalit brauzerdan to'g'ridan-to'g'ri yuboriladi (shaxsiy foydalanish uchun). Ommaviy joylashtirsangiz, backend proxy qo'shing.
- Skaner qilingan (rasmli) PDF'lardan matn o'qilmaydi.
- Mikrofon/nutqni tanish Chrome/Edge'da ishlaydi.
