// Cloudflare Worker: brauzerdan Cloudflare Workers AI ga so'rov yuborishga ruxsat beruvchi (CORS) oraliq proxy.
// Faqat quyidagi saytlardan chaqirilishi mumkin. Saytingiz manzili boshqacha bo'lsa, shu ro'yxatni o'zgartiring.
const ALLOWED_ORIGINS = [
  'https://lingua-ai1.netlify.app',
  'http://localhost:5173',
];

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || '';
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Headers': 'authorization, content-type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!allowed) return new Response('Forbidden', { status: 403, headers: cors });

    const url = new URL(req.url);
    // faqat Workers AI yo'li ochiq: /client/v4/accounts/<ID>/ai/...
    if (!/^\/client\/v4\/accounts\/[^/]+\/ai\//.test(url.pathname)) {
      return new Response('Not found', { status: 404, headers: cors });
    }

    const headers = new Headers(req.headers);
    headers.delete('origin');
    headers.delete('referer');

    const res = await fetch('https://api.cloudflare.com' + url.pathname + url.search, {
      method: req.method,
      headers,
      body: req.method === 'GET' ? undefined : req.body,
    });

    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
