const SUPABASE_URL = 'https://makucgxxyxbtylafurqb.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_-qlJAjihOczElqJOPf_jqg_iE8RQTES';
const SITE_URL = 'https://vibedaily.vercel.app';
const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80';

function esc(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function plain(value) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);
}
export async function onRequest({ params, request }) {
  const code = String(params.id || '').trim();
  const lang = new URL(request.url).searchParams.get('lang') === 'en' ? 'en' : 'th';
  if (!/^[a-zA-Z0-9-]{1,120}$/.test(code)) return new Response('Invalid article link', { status: 400 });
  const query = new URLSearchParams({
    select: 'id,share_code,title_th,title_en,excerpt_th,excerpt_en,cover_image_url,status',
    or: '(share_code.eq.' + code + ',id.eq.' + code + ')',
    status: 'eq.published',
    limit: '1'
  });
  const result = await fetch(SUPABASE_URL + '/rest/v1/articles?' + query, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, Accept: 'application/json' }
  });
  if (!result.ok) return new Response('Unable to load article', { status: 502 });
  const rows = await result.json();
  const article = rows && rows[0];
  if (!article) return new Response('<!doctype html><html lang="th"><meta charset="utf-8"><title>ไม่พบข่าว | VIBE DAILY</title><body><p>ไม่พบข่าวนี้</p><a href="/">กลับสู่ VIBE DAILY</a></body></html>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  const title = lang === 'en' ? (article.title_en || article.title_th) : (article.title_th || article.title_en);
  const description = plain(lang === 'en' ? (article.excerpt_en || article.excerpt_th || title) : (article.excerpt_th || article.excerpt_en || title)) || title;
  const image = /^https:\/\//i.test(article.cover_image_url || '') ? article.cover_image_url : FALLBACK_IMAGE;
  const shortUrl = SITE_URL + '/n/' + encodeURIComponent(article.share_code || code) + '?lang=' + lang;
  const readerUrl = SITE_URL + '/?article=' + encodeURIComponent(article.id) + '&lang=' + lang;
  const html = '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(title) + ' | VIBE DAILY</title><meta name="description" content="' + esc(description) + '">' +
    '<link rel="canonical" href="' + esc(shortUrl) + '">' +
    '<meta property="og:type" content="article"><meta property="og:site_name" content="VIBE DAILY">' +
    '<meta property="og:title" content="' + esc(title) + '"><meta property="og:description" content="' + esc(description) + '">' +
    '<meta property="og:image" content="' + esc(image) + '"><meta property="og:image:secure_url" content="' + esc(image) + '">' +
    '<meta property="og:url" content="' + esc(shortUrl) + '"><meta name="twitter:card" content="summary_large_image">' +
    '<meta name="twitter:title" content="' + esc(title) + '"><meta name="twitter:description" content="' + esc(description) + '">' +
    '<meta name="twitter:image" content="' + esc(image) + '"><meta http-equiv="refresh" content="0;url=' + esc(readerUrl) + '">' +
    '</head><body><p><a href="' + esc(readerUrl) + '">อ่านข่าวฉบับเต็ม / Read full article</a></p><img src="' + esc(image) + '" alt="' + esc(title) + '" style="max-width:100%"><script>window.location.replace(' + JSON.stringify(readerUrl) + ');</script></body></html>';
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600' } });
}
