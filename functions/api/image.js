function getKV(env) {
  if (typeof SUBMISSIONS_KV !== 'undefined' && SUBMISSIONS_KV) {
    return SUBMISSIONS_KV;
  }
  if (env && env.SUBMISSIONS_KV) {
    return env.SUBMISSIONS_KV;
  }
  return null;
}

export async function onRequestGet({ request, env }) {
  const kv = getKV(env);
  if (!kv) {
    return new Response('KV not bound', { status: 503 });
  }

  const url = new URL(request.url);
  const id = String(url.searchParams.get('id') || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!id) {
    return new Response('Missing id', { status: 400 });
  }

  const dataUrl = await kv.get(`img_${id}`);
  if (!dataUrl) {
    return new Response('Image not found', { status: 404 });
  }

  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return new Response('Invalid image data', { status: 500 });
  }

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
