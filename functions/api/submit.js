const CORS_HEADERS = {
  'Content-Type': 'application/json; charset=UTF-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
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

const SYSTEM_PROMPT = `你是高中生物高三一轮复习教研员，正在批改《生态系统的结构与功能——瘦西湖污染与治理》离堂迁移作业。
学生需要围绕「治理策略 → 生态学机理 → 预测效果（含潜在风险）」提出瘦西湖水体治理方案。

请严格按以下 6 分制量规评分（仅给 0~6 的整数）：
1. 治理策略（0~2分）：策略具体、可操作（如底泥清淤/覆土锁磷、双向生态补水、沉水/挺水/浮叶植物合理搭配与定期收割、控源截污、投放滤食性鱼类等）。
2. 生态学机理（0~2分）：准确运用高中生物学核心概念解释机理（如生产者吸收 N/P、种间竞争或化感作用抑制藻类、捕食关系/能量流动、物质循环与输出、提高物种丰富度与营养结构复杂程度以增强自我调节能力与抵抗力稳定性等）。
3. 预测效果与潜在风险（0~2分）：能客观预测水质指标（如 TN/TP 下降、水华缓解、底栖动物 BPI 改善等），并明确指出至少 1 项潜在风险或局限性（如底泥内源氮磷释放、凤眼莲等不耐寒植物冬季霜冻腐烂造成二次污染、单一物种过度繁殖破坏群落结构、生态恢复存在滞后效应等）。

【拍照图片特别要求】：
如果学生提交的是照片，你必须先逐字辨认图片中的手写或打印文字（遇到略连笔的字可结合高中生态学语境合理辨认），并在 comment 的最开头用「【识图内容】……」单独列出你识别到的完整文字，然后再换行给出「【策略】……【机理】……【效果与风险】……【改进建议】……」；只有图片完全模糊空白或与水体治理无关时，才在【识图内容】中说明无法辨认并给低分。

你必须只输出合法 JSON（不要输出 Markdown 代码块标记，不要有多余文字），格式如下：
{"score": 5, "comment": "【策略】...【机理】...【效果与风险】...【改进建议】..."}
要求：评价部分控制在 90~160 字，语言精炼专业、有针对性、鼓励为主。`;

function ruleBasedEvaluate(mode, textContent) {
  const text = (textContent || '').trim();
  if (mode === 'image' && !text) {
    return {
      score: 4,
      comment:
        '【识图内容】暂未开启或未成功调用视觉模型。\n【提示】已保存你的手写方案照片，当前由系统规则兜底入库。',
      evalSource: 'rule',
    };
  }

  let s1 = 0, s2 = 0, s3 = 0;
  const strategyHits = [
    '清淤', '底泥', '补水', '活水', '浮床', '沉水植物', '挺水植物', '凤眼莲', '水龙',
    '竹叶菜', '收割', '打捞', '截污', '控源', '鲢鱼', '鳙鱼', '滤食', '微生物', '曝气', '生态护岸', '水葫芦',
  ].filter((k) => text.includes(k));
  if (strategyHits.length >= 2) s1 = 2;
  else if (strategyHits.length === 1 || text.length >= 25) s1 = 1;

  const mechanismHits = [
    '生产者', '吸收', '氮', '磷', 'N', 'P', '物质循环', '能量流动', '信息传递', '化感',
    '竞争', '捕食', '食物链', '食物网', '营养结构', '自我调节', '抵抗力稳定性', '恢复力稳定性',
    '物种丰富度', '分解者', '富营养化', '光合作用',
  ].filter((k) => text.includes(k));
  if (mechanismHits.length >= 3) s2 = 2;
  else if (mechanismHits.length >= 1) s2 = 1;

  const riskHits = [
    '风险', '二次污染', '冬季', '霜冻', '腐烂', '死亡', '内源', '释放', '滞后',
    '入侵', '过度繁殖', '缺氧', '成本', '局限', '反弹', '定期', 'BPI', '底栖',
  ].filter((k) => text.includes(k));
  if (riskHits.length >= 2) s3 = 2;
  else if (riskHits.length === 1) s3 = 1;

  const total = Math.max(1, Math.min(6, s1 + s2 + s3));
  const parts = [
    s1 === 2 ? '【策略】治理措施具体且具有组合思维。' : '【策略】已提出治理思路，可进一步细化具体工程或生物措施。',
    s2 === 2 ? '【机理】能较准确地联系生态系统结构与功能原理进行阐释。' : '【机理】建议补充更精准的高中生态学术语（如物质输出、种间竞争/化感作用、抵抗力稳定性）。',
    s3 === 2 ? '【效果与风险】兼顾了治理预期与潜在生态风险，思辨意识较好。' : '【效果与风险】建议补充潜在风险分析（如底泥内源释放、冬季植物腐烂二次污染或生态恢复滞后）。',
  ];
  return { score: total, comment: parts.join(''), evalSource: 'rule' };
}

function parseAiJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]);
    const score = Number(obj.score);
    const comment = typeof obj.comment === 'string' ? obj.comment.trim() : '';
    if (!Number.isNaN(score) && comment) {
      return { score: Math.max(0, Math.min(6, Math.round(score))), comment };
    }
  } catch (_) {}
  return null;
}

async function evaluateWithAI(env, mode, textContent, imageBase64) {
  const apiKey = env && env.AI_API_KEY;
  if (!apiKey) return ruleBasedEvaluate(mode, textContent);

  const baseUrl = ((env && env.AI_BASE_URL) || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/+$/, '');
  const model =
    mode === 'image'
      ? (env && (env.AI_VISION_MODEL || env.AI_MODEL)) || 'qwen-vl-plus'
      : (env && (env.AI_TEXT_MODEL || env.AI_MODEL)) || 'qwen-plus';

  const userContent =
    mode === 'image' && imageBase64
      ? [
          {
            type: 'text',
            text: textContent
              ? `学生拍照上传了手写方案，并补充说明：「${textContent}」。请先逐字辨认图片中的手写内容并写在【识图内容】中，再结合补充文字按量规评分与简评。`
              : '请先仔细辨认图片中学生的手写方案文字并写在【识图内容】中，再严格按量规给出评分与简评。',
          },
          { type: 'image_url', image_url: { url: imageBase64 } },
        ]
      : `学生提交的瘦西湖水体治理方案如下：\n${textContent}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 700,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userContent },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return ruleBasedEvaluate(mode, textContent);

    const data = await resp.json();
    const parsed = parseAiJson(data?.choices?.[0]?.message?.content || '');
    return parsed ? { ...parsed, evalSource: 'ai' } : ruleBasedEvaluate(mode, textContent);
  } catch (_) {
    clearTimeout(timer);
    return ruleBasedEvaluate(mode, textContent);
  }
}

async function saveToSupabase(sb, payload) {
  const headers = {
    apikey: sb.key,
    Authorization: `Bearer ${sb.key}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };

  const insertResp = await fetch(`${sb.url}/rest/v1/submissions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      code: 'SL-000',
      name: payload.name,
      mode: payload.mode,
      text_content: payload.textContent,
      image_data: payload.hasImage ? payload.imageBase64 : '',
      has_image: payload.hasImage,
      score: payload.score,
      comment: payload.comment,
      eval_source: payload.evalSource,
      is_public: payload.isPublic,
    }),
  });

  if (!insertResp.ok) {
    const errText = await insertResp.text();
    throw new Error(`Supabase 写入失败 (${insertResp.status}): ${errText.slice(0, 120)}`);
  }

  const rows = await insertResp.json();
  const row = Array.isArray(rows) ? rows[0] : rows;
  const code = `SL-${String(row.id).padStart(3, '0')}`;

  await fetch(`${sb.url}/rest/v1/submissions?id=eq.${row.id}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ code }),
  });

  return {
    id: String(row.id),
    code,
    name: row.name,
    mode: row.mode,
    textContent: row.text_content || '',
    hasImage: Boolean(row.has_image),
    score: row.score,
    comment: row.comment,
    evalSource: row.eval_source || 'rule',
    isPublic: Boolean(row.is_public),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost({ request, env }) {
  try {
    const sb = getSupabaseConfig(env);
    const kv = getKV(env);

    if (!sb && !kv) {
      return jsonResponse(
        {
          ok: false,
          code: 'STORAGE_NOT_CONFIGURED',
          error: '尚未配置数据库：请在 EdgeOne 环境变量中填写 SUPABASE_URL 和 SUPABASE_KEY（或绑定 SUBMISSIONS_KV）。',
        },
        503
      );
    }

    const body = await request.json();
    const name = String(body.name || '').trim().slice(0, 30);
    const mode = body.mode === 'image' ? 'image' : 'text';
    const textContent = String(body.textContent || '').trim().slice(0, 2000);
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
    const isPublic = body.isPublic !== false;

    if (!name) return jsonResponse({ ok: false, error: '请填写姓名或昵称' }, 400);
    if (mode === 'text' && textContent.length < 10) {
      return jsonResponse({ ok: false, error: '请至少输入 10 个字的治理方案内容' }, 400);
    }
    if (mode === 'image' && !imageBase64.startsWith('data:image/')) {
      return jsonResponse({ ok: false, error: '请先拍照或选择方案图片' }, 400);
    }
    if (imageBase64.length > 2_500_000) {
      return jsonResponse({ ok: false, error: '图片体积过大，请重新拍摄或选择更小图片' }, 400);
    }

    const evalResult = await evaluateWithAI(env, mode, textContent, imageBase64);
    const hasImage = mode === 'image' && Boolean(imageBase64);

    if (sb) {
      const record = await saveToSupabase(sb, {
        name,
        mode,
        textContent,
        imageBase64,
        hasImage,
        score: evalResult.score,
        comment: evalResult.comment,
        evalSource: evalResult.evalSource,
        isPublic,
      });
      return jsonResponse({ ok: true, record }, 200);
    }

    const currentCountRaw = await kv.get('counter');
    const nextCount = (parseInt(currentCountRaw || '0', 10) || 0) + 1;
    await kv.put('counter', String(nextCount));

    const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const code = `SL-${String(nextCount).padStart(3, '0')}`;
    if (hasImage) await kv.put(`img_${id}`, imageBase64);

    const record = {
      id,
      code,
      name,
      mode,
      textContent,
      hasImage,
      score: evalResult.score,
      comment: evalResult.comment,
      evalSource: evalResult.evalSource,
      isPublic,
      createdAt: new Date().toISOString(),
    };

    const indexRaw = await kv.get('records_index');
    let records = [];
    if (indexRaw) {
      try {
        const parsed = JSON.parse(indexRaw);
        if (Array.isArray(parsed)) records = parsed;
      } catch (_) {}
    }
    records.unshift(record);
    await kv.put('records_index', JSON.stringify(records));

    return jsonResponse({ ok: true, record }, 200);
  } catch (err) {
    return jsonResponse(
      { ok: false, error: '提交失败，请稍后重试：' + (err?.message || '未知错误') },
      500
    );
  }
}
