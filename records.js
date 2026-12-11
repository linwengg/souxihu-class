const CORS_HEADERS = {
  'Content-Type': 'application/json; charset=UTF-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-admin-pass',
  'Cache-Control': 'no-store',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS_HEADERS });
}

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

function mapSupabaseRow(r, includeName) {
  const out = {
    id: String(r.id),
    code: r.code || `SL-${String(r.id).padStart(3, '0')}`,
    mode: r.mode || 'text',
    textContent: r.text_content || '',
    hasImage: Boolean(r.has_image),
    score: Number(r.score) || 0,
    comment: r.comment || '',
    evalSource: r.eval_source || 'rule',
    createdAt: r.created_at || '',
  };
  if (includeName) {
    out.name = r.name || '';
    out.isPublic = Boolean(r.is_public);
  }
  return out;
}

async function querySupabase(sb, queryStr) {
  const resp = await fetch(`${sb.url}/rest/v1/submissions?${queryStr}`, {
    headers: {
      apikey: sb.key,
      Authorization: `Bearer ${sb.key}`,
    },
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Supabase 查询失败 (${resp.status}): ${errText.slice(0, 120)}`);
  }
  return await resp.json();
}

async function readKvRecords(kv) {
  const raw = await kv.get('records_index');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ request, env }) {
  try {
    const sb = getSupabaseConfig(env);
    const kv = getKV(env);
    if (!sb && !kv) {
      return jsonResponse(
        {
          ok: false,
          code: 'STORAGE_NOT_CONFIGURED',
          error: '尚未配置数据库：请在 EdgeOne 环境变量中填写 SUPABASE_URL 和 SUPABASE_KEY。',
        },
        503
      );
    }

    const url = new URL(request.url);
    const mode = url.searchParams.get('mode') || 'public';

    if (sb) {
      if (mode === 'mine') {
        const name = String(url.searchParams.get('name') || '').trim();
        if (!name) return jsonResponse({ ok: false, error: '请输入姓名或昵称后再查询' }, 400);
        const rows = await querySupabase(
          sb,
          'select=id,code,name,mode,text_content,has_image,score,comment,eval_source,is_public,created_at&order=id.desc&limit=500'
        );
        const lower = name.toLowerCase();
        const matched = rows
          .filter((r) => String(r.name || '').trim().toLowerCase() === lower)
          .map((r) => mapSupabaseRow(r, true));
        return jsonResponse({ ok: true, records: matched });
      }

      if (mode === 'admin') {
        const expected = (env && env.ADMIN_PASS) || '666666';
        const provided = request.headers.get('x-admin-pass') || '';
        if (provided !== expected) return jsonResponse({ ok: false, error: '教师口令不正确' }, 401);
        const rows = await querySupabase(
          sb,
          'select=id,code,name,mode,text_content,has_image,score,comment,eval_source,is_public,created_at&order=id.desc&limit=1000'
        );
        const records = rows.map((r) => mapSupabaseRow(r, true));
        const total = records.length;
        const avgScore =
          total > 0 ? Number((records.reduce((s, r) => s + r.score, 0) / total).toFixed(2)) : 0;
        const publicCount = records.filter((r) => r.isPublic).length;
        return jsonResponse({ ok: true, stats: { total, avgScore, publicCount }, records });
      }

      // Public anonymous wall: never select name column
      const rows = await querySupabase(
        sb,
        'select=id,code,mode,text_content,has_image,score,comment,eval_source,created_at&is_public=eq.true&order=id.desc&limit=500'
      );
      return jsonResponse({ ok: true, records: rows.map((r) => mapSupabaseRow(r, false)) });
    }

    // Fallback: EdgeOne KV
    const records = await readKvRecords(kv);
    if (mode === 'mine') {
      const name = String(url.searchParams.get('name') || '').trim();
      if (!name) return jsonResponse({ ok: false, error: '请输入姓名或昵称后再查询' }, 400);
      const lower = name.toLowerCase();
      return jsonResponse({
        ok: true,
        records: records.filter((r) => String(r.name || '').trim().toLowerCase() === lower),
      });
    }
    if (mode === 'admin') {
      const expected = (env && env.ADMIN_PASS) || '666666';
      const provided = request.headers.get('x-admin-pass') || '';
      if (provided !== expected) return jsonResponse({ ok: false, error: '教师口令不正确' }, 401);
      const total = records.length;
      const avgScore =
        total > 0
          ? Number((records.reduce((sum, r) => sum + (Number(r.score) || 0), 0) / total).toFixed(2))
          : 0;
      const publicCount = records.filter((r) => r.isPublic).length;
      return jsonResponse({ ok: true, stats: { total, avgScore, publicCount }, records });
    }

    const publicList = records
      .filter((r) => r.isPublic)
      .map((r) => ({
        id: r.id,
        code: r.code,
        mode: r.mode,
        textContent: r.textContent,
        hasImage: Boolean(r.hasImage),
        score: r.score,
        comment: r.comment,
        evalSource: r.evalSource,
        createdAt: r.createdAt,
      }));
    return jsonResponse({ ok: true, records: publicList });
  } catch (err) {
    return jsonResponse({ ok: false, error: '查询失败：' + (err?.message || '未知错误') }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const sb = getSupabaseConfig(env);
    const kv = getKV(env);
    if (!sb && !kv) return jsonResponse({ ok: false, error: '数据库未配置' }, 503);

    const expected = (env && env.ADMIN_PASS) || '666666';
    const provided = request.headers.get('x-admin-pass') || '';
    if (provided !== expected) return jsonResponse({ ok: false, error: '教师口令不正确' }, 401);

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) return jsonResponse({ ok: false, error: '缺少记录 ID' }, 400);

    if (sb) {
      const cleanId = String(id).replace(/[^0-9]/g, '');
      const resp = await fetch(`${sb.url}/rest/v1/submissions?id=eq.${cleanId}`, {
        method: 'DELETE',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
        },
      });
      if (!resp.ok) throw new Error(`Supabase 删除失败 (${resp.status})`);
      return jsonResponse({ ok: true });
    }

    const records = await readKvRecords(kv);
    const next = records.filter((r) => r.id !== id);
    await kv.put('records_index', JSON.stringify(next));
    try {
      await kv.delete(`img_${id}`);
    } catch (_) {}
    return jsonResponse({ ok: true, remaining: next.length });
  } catch (err) {
    return jsonResponse({ ok: false, error: '删除失败：' + (err?.message || '未知错误') }, 500);
  }
}
