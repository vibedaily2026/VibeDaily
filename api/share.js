const SUPABASE_URL = 'https://makucgxxyxbtylafurqb.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_-qlJAjihOczElqJOPf_jqg_iE8RQTES';
const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80';

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function plainText(value) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 260);
}

module.exports = async function handler(req, res) {
  const id = String(req.query.id || '').trim();
  const lang = req.query.lang === 'en' ? 'en' : 'th';
  if (!id || id.length > 120 || /[\r\n]/.test(id)) {
    res.status(400).send('Invalid article ID');
    return;
  }

  try {
    // Short share codes are not UUIDs. Query the matching column only;
    // mixing share_code and UUID id in one OR filter makes Postgres cast
    // short codes to UUID and fail before it can return the matching row.
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    const query = new URLSearchParams({
      select: 'id,share_code,title_th,title_en,excerpt_th,excerpt_en,cover_image_url,status',
      [isUuid ? 'id' : 'share_code']: 'eq.' + id,
      status: 'eq.published',
      limit: '1'
    });
    const response = await fetch(SUPABASE_URL + '/rest/v1/articles?' + query.toString(), {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
        Accept: 'application/json'
      }
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error('VIBE DAILY article lookup failed:', response.status, detail.slice(0, 500));
      throw new Error('Article lookup failed (' + response.status + ')');
    }
    const rows = await response.json();
    const article = rows && rows[0];
    if (!article) {
      res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send('<!doctype html><html lang="th"><meta charset="utf-8"><title>ไม่พบข่าว | VIBE DAILY</title><body><p>ไม่พบข่าวนี้ หรือข่าวอาจถูกนำออกจากระบบแล้ว</p><a href="/">กลับสู่ VIBE DAILY</a></body></html>');
      return;
    }

    const title = lang === 'en'
      ? (article.title_en || article.title_th || 'VIBE DAILY')
      : (article.title_th || article.title_en || 'VIBE DAILY');
    const description = plainText(lang === 'en'
      ? (article.excerpt_en || article.excerpt_th || title)
      : (article.excerpt_th || article.excerpt_en || title)) || title;
    const siteUrl = 'https://' + String(req.headers.host || 'vibedaily.vercel.app').replace(/[^a-zA-Z0-9.:-]/g, '');
    const shareCode = String(article.share_code || article.id);
    // Serve the cover from this site's own origin for consistent social crawler access.
    // Version the share image URL so LINE and other crawlers can refresh previously cached thumbnails.
    const image = article.cover_image_url
      ? siteUrl + '/api/og-image?id=' + encodeURIComponent(shareCode) + '&v=2'
      : FALLBACK_IMAGE;
    const canonical = siteUrl + '/n/' + encodeURIComponent(shareCode);
    const readerUrl = siteUrl + '/?article=' + encodeURIComponent(String(article.id)) + '&lang=' + lang + '&share=' + encodeURIComponent(String(article.share_code || article.id));
    const html = '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(title) + ' | VIBE DAILY</title>' +
      '<meta name="description" content="' + escapeHtml(description) + '">' +
      '<link rel="canonical" href="' + escapeHtml(canonical) + '">' +
      '<meta property="og:type" content="article">' +
      '<meta property="og:site_name" content="VIBE DAILY">' +
      '<meta property="og:title" content="' + escapeHtml(title) + '">' +
      '<meta property="og:description" content="' + escapeHtml(description) + '">' +
      '<meta property="og:image" content="' + escapeHtml(image) + '">' +
      '<meta property="og:image:secure_url" content="' + escapeHtml(image) + '">' +
      '<meta property="og:image:type" content="image/jpeg">' +
      '<meta property="og:image:width" content="1200">' +
      '<meta property="og:image:height" content="630">' +
      '<meta property="og:image:alt" content="' + escapeHtml(title) + '">' +
      '<meta property="og:url" content="' + escapeHtml(canonical) + '">' +
      '<meta name="twitter:card" content="summary_large_image">' +
      '<meta name="twitter:title" content="' + escapeHtml(title) + '">' +
      '<meta name="twitter:description" content="' + escapeHtml(description) + '">' +
      '<meta name="twitter:image" content="' + escapeHtml(image) + '">' +
      '<meta name="twitter:image:alt" content="' + escapeHtml(title) + '">' +
      '<style>body{font-family:Arial,sans-serif;max-width:760px;margin:40px auto;padding:0 18px;color:#141413}img{width:100%;height:auto;border-radius:12px}a{color:#b91c1c}</style>' +
      '</head><body><p><strong>VIBE DAILY</strong></p><img src="' + escapeHtml(image) + '" alt="' + escapeHtml(title) + '">' +
      '<h1>' + escapeHtml(title) + '</h1><p>' + escapeHtml(description) + '</p>' +
      '<p><a href="' + escapeHtml(readerUrl) + '">อ่านข่าวฉบับเต็ม / Read full article</a></p>' +
      '<script>window.location.replace(' + JSON.stringify(readerUrl) + ');</script>' +
      '</body></html>';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.status(200).send(html);
  } catch (error) {
    console.error('VIBE DAILY share page error:', error);
    res.status(502).setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send('ไม่สามารถโหลดข้อมูลข่าวเพื่อสร้างลิงก์แชร์ได้ในขณะนี้');
  }
};
