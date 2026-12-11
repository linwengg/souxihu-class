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
  if (typeof SUBMISSIONS_KV !== 'undefined' && SUBMISSIONS_KV) {
    return SUBMISSIONS_KV;
  }
  if (env && env.SUBMISSIONS_KV) {
    return env.SUBMISSIONS_KV;
  }
  return null;
}

async function readRecords(kv) {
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
    const kv = getKV(env);
    if (!kv) {
      return jsonResponse(
        {
          ok: false,
          code: 'KV_NOT_BOUND',
          error: '尚未在 EdgeOne Pages 控制台绑定 KV 命名空间 SUBMISSIONS_KV。',
        },
        503
      );
    }

    const url = new URL(request.url);
    const mode = url.searchParams.get('mode') || 'public';
    const records = await readRecords(kv);

    if (mode === 'mine') {
      const name = String(url.searchParams.get('name') || '').trim();
      if (!name) {
        return jsonResponse({ ok: false, error: '请输入姓名或昵称后再查询' }, 400);
      }
      const lower = name.toLowerCase();
      const matched = records.filter((r) => String(r.name || '').trim().toLowerCase() === lower);
      return jsonResponse({ ok: true, records: matched });
    }

    if (mode === 'admin') {
      const expected = (env && env.ADMIN_PASS) || '666666';
      const provided = request.headers.get('x-admin-pass') || '';
      if (provided !== expected) {
        return jsonResponse({ ok: false, error: '教师口令不正确' }, 401);
      }
      const total = records.length;
      const avgScore =
        total > 0
          ? Number((records.reduce((sum, r) => sum + (Number(r.score) || 0), 0) / total).toFixed(2))
          : 0;
      const publicCount = records.filter((r) => r.isPublic).length;
      return jsonResponse({
        ok: true,
        stats: { total, avgScore, publicCount },
        records,
      });
    }

    // Default: public anonymous gallery — strip student names strictly on the server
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
    const kv = getKV(env);
    if (!kv) {
      return jsonResponse({ ok: false, error: 'KV 未绑定' }, 503);
    }

    const expected = (env && env.ADMIN_PASS) || '666666';
    const provided = request.headers.get('x-admin-pass') || '';
    if (provided !== expected) {
      return jsonResponse({ ok: false, error: '教师口令不正确' }, 401);
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return jsonResponse({ ok: false, error: '缺少记录 ID' }, 400);
    }

    const records = await readRecords(kv);
    const next = records.filter((r) => r.id !== id);
    await kv.put('records_index', JSON.stringify(next));
    try {
      await kv.delete(`img_${id}`);
    } catch (_) {
      // Ignore if image key does not exist
    }

    return jsonResponse({ ok: true, remaining: next.length });
  } catch (err) {
    return jsonResponse({ ok: false, error: '删除失败：' + (err?.message || '未知错误') }, 500);
  }
}
