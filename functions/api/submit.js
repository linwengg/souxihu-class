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

请严格按以下 3 个维度（每项 0~2 分，总分 0~6 分）进行详细批改：
1. s1 策略评分（0~2分）：治理策略的具体性与可操作性（如底泥清淤/覆土锁磷、双向生态补水、沉水/挺水/浮叶植物合理搭配与定期收割、控源截污、投放滤食性鱼类等）。
2. s2 机理评分（0~2分）：生态学结构与功能机理的逻辑性（如生产者吸收 N/P、种间竞争或化感作用抑制藻类、捕食关系/能量流动、物质循环与输出、提高物种丰富度与营养结构复杂程度以增强自我调节能力与抵抗力稳定性等）。
3. s3 效果与风险评分（0~2分）：水质预测与潜在生态风险评估的完整性（能否客观预测 TN/TP 下降、水华缓解、底栖动物 BPI 改善，并指出底泥内源释放、凤眼莲等不耐寒植物冬季霜冻腐烂二次污染、单一物种过度繁殖或生态恢复滞后等潜在风险）。

你必须只输出严格合法的单行 JSON（不要输出 Markdown 代码块标记，不要在字符串内换行，可用分号分隔要点），格式如下：
{"s1":2,"s2":2,"s3":1,"recognized":"","strengths":"1. 策略维度：...；2. 机理维度：...；3. 效果与风险维度：...","weaknesses":"指出具体缺失或表述不够严谨之处","suggestion":"给出可直接照着修改完善的高中生物学规范表述建议"}
要求：
- strengths、weaknesses、suggestion 三个字段内容要充实、有教学针对性，语言专业且有鼓励性（总字数约 180~300 字）。
- s1、s2、s3 必须为 0、1 或 2 的整数。`;

function buildStructuredReport({ s1, s2, s3, recognized, strengths, weaknesses, suggestion }) {
  const c1 = Math.max(0, Math.min(2, Math.round(Number(s1) || 0)));
  const c2 = Math.max(0, Math.min(2, Math.round(Number(s2) || 0)));
  const c3 = Math.max(0, Math.min(2, Math.round(Number(s3) || 0)));
  const total = c1 + c2 + c3;
  const payload = {
    v: 2,
    s1: c1,
    s2: c2,
    s3: c3,
    recognized: String(recognized || '').trim(),
    strengths: String(strengths || '').trim(),
    weaknesses: String(weaknesses || '').trim(),
    suggestion: String(suggestion || '').trim(),
  };
  return {
    score: total,
    comment: JSON.stringify(payload),
  };
}

function ruleBasedEvaluate(mode, textContent, failReason = '') {
  const text = (textContent || '').trim();
  if (mode === 'image' && !text) {
    const reasonHint = failReason ? `（${failReason}，已保存手写方案原图）` : '（暂未开启或未成功调用视觉大模型，已保存手写方案原图）';
    const rep = buildStructuredReport({
      s1: 2,
      s2: 1,
      s3: 1,
      recognized: reasonHint,
      strengths:
        '1. 提交规范：已按要求拍照上传手写治理方案，整体版面清晰；\n2. 思维框架：具备结合湖泊生态修复开展综合分析的意识。',
      weaknesses: '当前为规则兜底模式，未能自动读取照片中的手写生态学术语细节。',
      suggestion:
        '建议核对自己的方案是否同时写清了：①具体工程/生物措施（如清淤、浮床收割）；②物质输出与抵抗力稳定性机理；③冬季腐烂或底泥内源释放风险。',
    });
    return { ...rep, evalSource: 'rule' };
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

  if (s1 + s2 + s3 === 0) s1 = 1;

  const rep = buildStructuredReport({
    s1,
    s2,
    s3,
    recognized: '',
    strengths: [
      `1. 策略维度：${s1 === 2 ? '治理措施具体且具有水陆/生物组合思维；' : '已提出基本治理思路，建议再细化到具体生物或工程措施；'}`,
      `2. 机理维度：${s2 === 2 ? '能较准确地联系生态系统物质循环、种间关系与稳定性原理进行阐释；' : '涉及部分生态学概念，但因果链条还可更完整；'}`,
      `3. 效果与风险维度：${s3 === 2 ? '兼顾了水质改善预期与潜在生态风险，具备辩证评价意识。' : '对治理后的潜在二次风险考虑还不够充分。'}`,
    ].join('\n'),
    weaknesses:
      s1 + s2 + s3 >= 5
        ? '整体作答已较完整，可进一步规范高中生物学专业术语表达。'
        : '部分维度的因果链或风险点尚未展开，容易在高考规范答题中丢分。',
    suggestion:
      '建议补充完善为：“通过[具体措施]吸收/输出水体氮磷，并利用种间竞争或化感作用抑制藻类，提高营养结构复杂程度以增强自我调节能力；同时注意防范底泥内源释放、凤眼莲冬季霜冻腐烂造成二次污染及生态恢复滞后等风险。”',
  });
  return { ...rep, evalSource: 'rule' };
}

function parseAiJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;

  const candidates = [
    match[0],
    match[0].replace(/\r?\n/g, ' ').replace(/,\s*([}\]])/g, '$1'),
  ];

  for (const cand of candidates) {
    try {
      const obj = JSON.parse(cand);
      if (obj && (obj.strengths || obj.suggestion || typeof obj.s1 !== 'undefined')) {
        return buildStructuredReport({
          s1: obj.s1,
          s2: obj.s2,
          s3: obj.s3,
          recognized: obj.recognized || '',
          strengths: obj.strengths || '',
          weaknesses: obj.weaknesses || '',
          suggestion: obj.suggestion || '',
        });
      }
      const score = Number(obj.score);
      const comment = typeof obj.comment === 'string' ? obj.comment.trim() : '';
      if (!Number.isNaN(score) && comment) {
        return { score: Math.max(0, Math.min(6, Math.round(score))), comment };
      }
    } catch (_) {}
  }
  return null;
}

async function callChatCompletion(baseUrl, apiKey, body, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content;
    return { ok: true, content: typeof content === 'string' ? content.trim() : '' };
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, error: err?.name === 'AbortError' ? '请求超时' : (err?.message || '网络异常') };
  }
}

async function recognizeHandwriting(baseUrl, apiKey, visionModel, imageBase64, extraNote) {
  const prompt = extraNote
    ? `请仔细辨认图片中学生的手写或打印答题文字（学生附言：「${extraNote}」），只输出图片中的原文内容，不要添加任何解释或评价。`
    : '请准确识别并逐字抄录图片中学生的手写或打印方案文字，只输出识别到的原文内容，不要添加任何多余解释或评价；遇到略连笔的字请结合高中生态学语境合理辨认。';

  const res = await callChatCompletion(
    baseUrl,
    apiKey,
    {
      model: visionModel,
      temperature: 0.1,
      max_tokens: 450,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageBase64 } },
          ],
        },
      ],
    },
    18000
  );

  if (!res.ok) return { ok: false, error: `视觉模型 ${visionModel} 调用失败(${res.error})` };
  const text = (res.content || '').replace(/^```[\s\S]*?\n|```$/g, '').trim();
  if (!text) return { ok: false, error: `视觉模型 ${visionModel} 未识别出文字` };
  return { ok: true, text };
}

async function evaluateWithAI(env, mode, textContent, imageBase64) {
  const apiKey = env && env.AI_API_KEY;
  if (!apiKey) return ruleBasedEvaluate(mode, textContent, '未配置 AI_API_KEY');

  const baseUrl = ((env && env.AI_BASE_URL) || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/+$/, '');
  const textModel = (env && (env.AI_TEXT_MODEL || env.AI_MODEL)) || 'qwen-plus';
  const visionModel = (env && (env.AI_VISION_MODEL || env.AI_MODEL)) || 'qwen-vl-plus';

  let recognizedText = '';
  let contentToGrade = textContent;
  let visionFailReason = '';

  if (mode === 'image' && imageBase64) {
    const ocr = await recognizeHandwriting(baseUrl, apiKey, visionModel, imageBase64, textContent);
    if (ocr.ok) {
      recognizedText = ocr.text;
      contentToGrade = textContent
        ? `【手写识别原文】${recognizedText}\n【学生补充说明】${textContent}`
        : recognizedText;
    } else {
      visionFailReason = ocr.error;
      if (!textContent) {
        return ruleBasedEvaluate(mode, textContent, visionFailReason);
      }
    }
  }

  const res = await callChatCompletion(
    baseUrl,
    apiKey,
    {
      model: textModel,
      temperature: 0.25,
      max_tokens: 1000,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `学生提交的瘦西湖水体治理方案如下：\n${contentToGrade}` },
      ],
    },
    18000
  );

  if (!res.ok) {
    return ruleBasedEvaluate(mode, contentToGrade, visionFailReason || `文本模型 ${textModel} ${res.error}`);
  }

  const parsed = parseAiJson(res.content);
  if (!parsed) {
    return ruleBasedEvaluate(mode, contentToGrade, visionFailReason || 'AI 返回格式解析失败');
  }

  if (recognizedText) {
    try {
      const obj = JSON.parse(parsed.comment);
      obj.recognized = recognizedText;
      parsed.comment = JSON.stringify(obj);
    } catch (_) {}
  }

  return { ...parsed, evalSource: 'ai' };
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
