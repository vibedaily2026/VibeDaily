const SUPABASE_URL = 'https://makucgxxyxbtylafurqb.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_-qlJAjihOczElqJOPf_jqg_iE8RQTES';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const authHeader = req.headers.authorization || '';
  const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const articleId = req.body?.articleId;
  const deeplKey = process.env.DEEPL_AUTH_KEY;
  if (!accessToken) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ CMS ใหม่' });
  if (!articleId || typeof articleId !== 'string') return res.status(400).json({ error: 'Article ID is required' });
  if (!deeplKey) return res.status(503).json({ error: 'ยังไม่ได้ตั้งค่า DEEPL_AUTH_KEY ใน Vercel Environment Variables' });

  const headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: 'Bearer ' + accessToken
  };

  try {
    const authResponse = await fetch(SUPABASE_URL + '/auth/v1/user', { headers });
    if (!authResponse.ok) return res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' });
    const user = await authResponse.json();

    const profileResponse = await fetch(
      SUPABASE_URL + '/rest/v1/profiles?select=role&id=eq.' + encodeURIComponent(user.id),
      { headers }
    );
    if (!profileResponse.ok) return res.status(403).json({ error: 'ไม่สามารถตรวจสอบสิทธิ์ CMS ได้' });
    const profiles = await profileResponse.json();
    if (!profiles[0] || !['admin', 'editor'].includes(profiles[0].role)) {
      return res.status(403).json({ error: 'บัญชีนี้ไม่มีสิทธิ์แปลข่าว' });
    }

    const articleResponse = await fetch(
      SUPABASE_URL + '/rest/v1/articles?select=id,title_th,title_en,excerpt_th,excerpt_en,content_th,content_en&id=eq.' + encodeURIComponent(articleId),
      { headers }
    );
    if (!articleResponse.ok) return res.status(502).json({ error: 'โหลดข่าวจากฐานข้อมูลไม่สำเร็จ' });
    const rows = await articleResponse.json();
    const article = rows[0];
    if (!article) return res.status(404).json({ error: 'ไม่พบข่าวที่ต้องการแปล' });

    const fields = [
      { source: 'title_th', target: 'title_en' },
      { source: 'excerpt_th', target: 'excerpt_en' },
      { source: 'content_th', target: 'content_en' }
    ];
    const pending = fields.filter(field => {
      const source = String(article[field.source] || '').trim();
      const existing = String(article[field.target] || '').trim();
      return source && (!existing || existing === source);
    });

    if (!pending.length) {
      return res.status(200).json({
        translated: false,
        titleEn: article.title_en || '',
        summaryEn: article.excerpt_en || '',
        contentEn: article.content_en || ''
      });
    }

    const form = new URLSearchParams();
    form.set('source_lang', 'TH');
    form.set('target_lang', 'EN-US');
    form.set('tag_handling', 'html');
    for (const field of pending) form.append('text', String(article[field.source]));

    if (Buffer.byteLength(form.toString(), 'utf8') > 120000) {
      return res.status(413).json({ error: 'เนื้อหาข่าวยาวเกินขนาดที่แปลได้ในครั้งเดียว กรุณาแบ่งเนื้อหาแล้วลองใหม่' });
    }

    const endpoint = deeplKey.endsWith(':fx')
      ? 'https://api-free.deepl.com/v2/translate'
      : 'https://api.deepl.com/v2/translate';
    const translationResponse = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'DeepL-Auth-Key ' + deeplKey,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: form.toString()
    });
    const translationPayload = await translationResponse.json().catch(() => ({}));
    if (!translationResponse.ok) {
      const message = translationPayload.message || 'Translation provider request failed';
      return res.status(502).json({ error: 'บริการแปลภาษาไม่สำเร็จ: ' + message });
    }

    const translations = translationPayload.translations || [];
    if (translations.length !== pending.length) {
      return res.status(502).json({ error: 'บริการแปลภาษาส่งผลลัพธ์กลับมาไม่ครบ' });
    }

    const updated = {};
    pending.forEach((field, index) => {
      updated[field.target] = translations[index].text || '';
    });

    const updateResponse = await fetch(
      SUPABASE_URL + '/rest/v1/articles?id=eq.' + encodeURIComponent(articleId),
      {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify(updated)
      }
    );
    if (!updateResponse.ok) {
      const detail = await updateResponse.text();
      return res.status(502).json({ error: 'แปลแล้วแต่บันทึกลงฐานข้อมูลไม่สำเร็จ: ' + detail.slice(0, 300) });
    }
    const savedRows = await updateResponse.json();
    const saved = savedRows[0] || { ...article, ...updated };

    return res.status(200).json({
      translated: true,
      titleEn: saved.title_en || '',
      summaryEn: saved.excerpt_en || '',
      contentEn: saved.content_en || ''
    });
  } catch (error) {
    console.error('Article translation error:', error);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดภายในระบบแปลข่าว กรุณาลองอีกครั้ง' });
  }
}
