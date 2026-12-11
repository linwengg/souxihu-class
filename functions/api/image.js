function getKV(env) {
  if (typeof SUBMISSIONS_KV !== 'undefined' && SUBMISSIONS_KV) return SUBMISSIONS_KV;
  if (env && env.SUBMISSIONS_KV) return env.SUBMISSIONS_KV;
  return null;
}

function getSupabaseConfig(env) {
  const url = (env && env.SUPABASE_URL ? String(env.SUPABASE_URL) : '').trim().replace(/\/+$/, '');
  const key = (env && env.SUPABASE_KEY ? String(env.SUPABASE_KEY) : '').trim();
  if (url && key) return { url, key };
  return null;
}

function dataUrlToResponse(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return new Response('Invalid image data', { status: 500 });

  const mime = match[1];
  const base64 = match[2];
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export async function onRequestGet({ request, env }) {
  const sb = getSupabaseConfig(env);
  const kv = getKV(env);
  if (!sb && !kv) return new Response('Storage not configured', { status: 503 });

  const url = new URL(request.url);
  const id = String(url.searchParams.get('id') || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!id) return new Response('Missing id', { status: 400 });

  if (sb) {
    const cleanId = id.replace(/[^0-9]/g, '');
    if (!cleanId) return new Response('Invalid id', { status: 400 });
    const resp = await fetch(`${sb.url}/rest/v1/submissions?select=image_data&id=eq.${cleanId}&limit=1`, {
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
      },
    });
    if (!resp.ok) return new Response('Image query failed', { status: 502 });
    const rows = await resp.json();
    const dataUrl = rows && rows[0] ? rows[0].image_data : '';
    if (!dataUrl) return new Response('Image not found', { status: 404 });
    return dataUrlToResponse(dataUrl);
  }

  const dataUrl = await kv.get(`img_${id}`);
  if (!dataUrl) return new Response('Image not found', { status: 404 });
  return dataUrlToResponse(dataUrl);
}
