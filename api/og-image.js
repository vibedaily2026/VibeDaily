const SUPABASE_URL = 'https://makucgxxyxbtylafurqb.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_-qlJAjihOczElqJOPf_jqg_iE8RQTES';
const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=1200&q=80';

module.exports = async function handler(req, res) {
  const id = String(req.query.id || '').trim();
  if (!id || id.length > 120 || /[\\r\\n]/.test(id)) {
    res.status(400).send('Invalid image ID');
    return;
  }

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    const query = new URLSearchParams({
      select: 'id,share_code,cover_image_url,status',
      [isUuid ? 'id' : 'share_code']: 'eq.' + id,
      status: 'eq.published',
      limit: '1'
    });
    const lookup = await fetch(SUPABASE_URL + '/rest/v1/articles?' + query.toString(), {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
        Accept: 'application/json'
      }
    });
    if (!lookup.ok) {
      res.status(502).send('Unable to look up article image');
      return;
    }
    const rows = await lookup.json();
    const article = rows && rows[0];
    if (!article) {
      res.status(404).send('Article not found');
      return;
    }

    // Only proxy images stored in this project's public article-media bucket.
    const allowedPrefix = SUPABASE_URL + '/storage/v1/object/public/article-media/';
    const imageUrl = String(article.cover_image_url || '');
    if (!imageUrl.startsWith(allowedPrefix)) {
      res.status(404).send('Article image not found');
      return;
    }

    const imageResponse = await fetch(imageUrl, { redirect: 'error' });
    if (!imageResponse.ok) {
      res.status(502).send('Unable to fetch article image');
      return;
    }
    const contentType = String(imageResponse.headers.get('content-type') || '').split(';')[0].toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(contentType)) {
      res.status(415).send('Unsupported article image type');
      return;
    }

    const bytes = Buffer.from(await imageResponse.arrayBuffer());
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) {
      res.status(413).send('Article image is too large');
      return;
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(bytes);
  } catch (error) {
    console.error('VIBE DAILY OG image proxy error:', error);
    res.status(502).send('Unable to load article image');
  }
};
