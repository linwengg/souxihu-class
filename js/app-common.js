window.SouxihuApp = (function () {
  const LOCAL_KEY = 'souxihu_demo_records_v1';
  const LOCAL_IMG_PREFIX = 'souxihu_demo_img_';

  function isLocalFile() {
    return window.location.protocol === 'file:';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch (_) {
      return iso;
    }
  }

  function showToast(msg) {
    let el = document.getElementById('app-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'app-toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function parseReport(comment, fallbackScore) {
    if (!comment || typeof comment !== 'string') return null;
    const trimmed = comment.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && (obj.v === 2 || typeof obj.strengths === 'string' || typeof obj.s1 !== 'undefined')) {
        const s1 = Number(obj.s1 ?? 0);
        const s2 = Number(obj.s2 ?? 0);
        const s3 = Number(obj.s3 ?? 0);
        return {
          s1,
          s2,
          s3,
          total: typeof fallbackScore === 'number' ? fallbackScore : s1 + s2 + s3,
          recognized: obj.recognized || '',
          strengths: obj.strengths || '',
          weaknesses: obj.weaknesses || '',
          suggestion: obj.suggestion || '',
        };
      }
    } catch (_) {}
    return null;
  }

  function formatPlainSummary(comment) {
    const rep = parseReport(comment);
    if (!rep) return String(comment || '');
    const parts = [];
    if (rep.recognized) parts.push(`【识图】${rep.recognized}`);
    if (rep.strengths) parts.push(rep.strengths);
    if (rep.weaknesses) parts.push(`【需改进】${rep.weaknesses}`);
    if (rep.suggestion) parts.push(`【建议】${rep.suggestion}`);
    return parts.join('\n');
  }

  function renderReportHtml(rec) {
    const score = Number(rec.score) || 0;
    const rep = parseReport(rec.comment, score);
    if (!rep) {
      return `<div class="ai-comment">${escapeHtml(rec.comment || '')}</div>`;
    }

    const recHtml = rep.recognized
      ? `<div class="ai-recognized-box"><strong>📷 AI 识图原文：</strong>${escapeHtml(rep.recognized)}</div>`
      : '';

    const strengthsHtml = escapeHtml(rep.strengths).replace(/\n/g, '<br/>');
    const weakHtml = rep.weaknesses
      ? `<div class="ai-box-weak"><strong>需要改进之处：</strong><br/>${escapeHtml(rep.weaknesses).replace(/\n/g, '<br/>')}</div>`
      : '';

    const suggestHtml = rep.suggestion
      ? `
        <div class="ai-box-suggest">
          <div class="ai-box-head">💡 AI 改进建议</div>
          <div><strong>建议完善为：</strong><br/>${escapeHtml(rep.suggestion).replace(/\n/g, '<br/>')}</div>
        </div>
      `
      : '';

    return `
      ${recHtml}
      <div class="ai-total-banner">
        <div class="ai-total-label">AI 总分</div>
        <div class="ai-total-num">${score} <span>/ 6</span></div>
      </div>
      <div class="ai-dim-grid">
        <div class="ai-dim-card">
          <div class="ai-dim-title">策略评分</div>
          <div class="ai-dim-score">${rep.s1} <span>/ 2 分</span></div>
          <div class="ai-dim-desc">治理策略的具体性与可操作性</div>
        </div>
        <div class="ai-dim-card">
          <div class="ai-dim-title">机理评分</div>
          <div class="ai-dim-score">${rep.s2} <span>/ 2 分</span></div>
          <div class="ai-dim-desc">生态学结构与功能机理逻辑性</div>
        </div>
        <div class="ai-dim-card">
          <div class="ai-dim-title">效果与风险评分</div>
          <div class="ai-dim-score">${rep.s3} <span>/ 2 分</span></div>
          <div class="ai-dim-desc">水质预测与潜在风险评估完整性</div>
        </div>
      </div>
      <div class="ai-box-strengths">
        <div class="ai-box-head">✨ AI 指出的优点</div>
        <div>${strengthsHtml}</div>
        ${weakHtml}
      </div>
      ${suggestHtml}
    `;
  }

  function compressImage(file, maxDim = 1600, quality = 0.84) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('解析图片失败'));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function localRuleEval(mode, textContent) {
    const text = (textContent || '').trim();
    const s1 =
      ['清淤', '底泥', '补水', '浮床', '沉水植物', '凤眼莲', '水龙', '收割', '截污', '鲢鱼', '鳙鱼'].filter((k) =>
        text.includes(k)
      ).length >= 2
        ? 2
        : 1;
    const s2 =
      ['生产者', '吸收', '氮', '磷', '物质循环', '能量流动', '信息传递', '化感', '竞争', '捕食', '自我调节', '稳定性'].filter(
        (k) => text.includes(k)
      ).length >= 2
        ? 2
        : 1;
    const s3 =
      ['风险', '二次污染', '冬季', '霜冻', '腐烂', '内源', '滞后', '入侵', 'BPI'].filter((k) => text.includes(k)).length >= 1
        ? 2
        : 1;
    const score = Math.min(6, s1 + s2 + s3);
    const payload = {
      v: 2,
      s1,
      s2,
      s3,
      recognized: mode === 'image' ? '（本地离线演示模式，已保存手写原图）' : '',
      strengths:
        '1. 策略维度：已围绕瘦西湖水体治理提出明确措施；\n2. 机理维度：能尝试结合生态系统结构与功能原理阐释；\n3. 效果与风险维度：具备预测修复效果与反思风险的意识。',
      weaknesses: '当前为本地离线演示模式，上线至 EdgeOne 后将由智谱大模型逐条精批。',
      suggestion: '可进一步明确“物质输出（定期收割）”与“冬季霜冻腐烂/底泥内源释放”两类典型风险。',
    };
    return { score, comment: JSON.stringify(payload), evalSource: 'demo' };
  }

  function readLocalRecords() {
    try {
      const arr = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function writeLocalRecords(arr) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(arr));
  }

  async function submitWork(payload) {
    if (!isLocalFile()) {
      try {
        const resp = await fetch('/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await resp.json();
        if (resp.ok && data.ok) {
          return { ...data, isDemo: false };
        }
        throw new Error(data.error || '提交失败');
      } catch (err) {
        if (err.message && !err.message.includes('Failed to fetch')) {
          throw err;
        }
      }
    }

    const list = readLocalRecords();
    const nextNum = list.length + 1;
    const id = 'demo_' + Date.now().toString(36);
    const code = 'SL-' + String(nextNum).padStart(3, '0');
    const ev = localRuleEval(payload.mode, payload.textContent);
    const hasImage = payload.mode === 'image' && Boolean(payload.imageBase64);
    if (hasImage) {
      try {
        localStorage.setItem(LOCAL_IMG_PREFIX + id, payload.imageBase64);
      } catch (_) {}
    }
    const record = {
      id,
      code,
      name: payload.name,
      mode: payload.mode,
      textContent: payload.textContent,
      hasImage,
      score: ev.score,
      comment: ev.comment,
      evalSource: ev.evalSource,
      isPublic: payload.isPublic !== false,
      createdAt: new Date().toISOString(),
    };
    list.unshift(record);
    writeLocalRecords(list);
    return { ok: true, record, isDemo: true };
  }

  async function fetchRecords(mode, params = {}) {
    if (!isLocalFile()) {
      try {
        const qs = new URLSearchParams({ mode, ...params });
        const headers = {};
        if (params.adminPass) {
          headers['x-admin-pass'] = params.adminPass;
          qs.delete('adminPass');
        }
        const resp = await fetch('/api/records?' + qs.toString(), { headers });
        const data = await resp.json();
        if (resp.ok && data.ok) {
          return { ...data, isDemo: false };
        }
        throw new Error(data.error || '加载失败');
      } catch (err) {
        if (err.message && !err.message.includes('Failed to fetch')) {
          throw err;
        }
      }
    }

    const list = readLocalRecords();
    if (mode === 'mine') {
      const target = String(params.name || '').trim().toLowerCase();
      return {
        ok: true,
        isDemo: true,
        records: list.filter((r) => String(r.name || '').trim().toLowerCase() === target),
      };
    }
    if (mode === 'admin') {
      const total = list.length;
      const avgScore = total ? Number((list.reduce((s, r) => s + (Number(r.score) || 0), 0) / total).toFixed(2)) : 0;
      const publicCount = list.filter((r) => r.isPublic).length;
      return { ok: true, isDemo: true, stats: { total, avgScore, publicCount }, records: list };
    }
    return {
      ok: true,
      isDemo: true,
      records: list.filter((r) => r.isPublic).map(({ name, ...rest }) => rest),
    };
  }

  async function deleteRecord(id, adminPass) {
    if (!isLocalFile()) {
      const resp = await fetch('/api/records?id=' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { 'x-admin-pass': adminPass || '' },
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) throw new Error(data.error || '删除失败');
      return data;
    }
    const next = readLocalRecords().filter((r) => r.id !== id);
    writeLocalRecords(next);
    localStorage.removeItem(LOCAL_IMG_PREFIX + id);
    return { ok: true };
  }

  function getImageSrc(record, isDemo) {
    if (!record || !record.hasImage) return '';
    if (isDemo || isLocalFile() || String(record.id).startsWith('demo_')) {
      return localStorage.getItem(LOCAL_IMG_PREFIX + record.id) || '';
    }
    return '/api/image?id=' + encodeURIComponent(record.id);
  }

  function openImageModal(src) {
    let mask = document.getElementById('img-modal-mask');
    if (!mask) {
      mask = document.createElement('div');
      mask.id = 'img-modal-mask';
      mask.className = 'modal-mask';
      mask.innerHTML = '<img alt="放大预览" />';
      mask.addEventListener('click', () => mask.classList.remove('show'));
      document.body.appendChild(mask);
    }
    mask.querySelector('img').src = src;
    mask.classList.add('show');
  }

  return {
    isLocalFile,
    escapeHtml,
    formatTime,
    showToast,
    parseReport,
    formatPlainSummary,
    renderReportHtml,
    compressImage,
    submitWork,
    fetchRecords,
    deleteRecord,
    getImageSrc,
    openImageModal,
  };
})();
