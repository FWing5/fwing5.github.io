import { STUDIO_CONFIG } from '../config.js?v=67d6716494e6';
import { loadImageElement } from './renderer.js?v=67d6716494e6';

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

async function imageSrcToDataUrl(src, maxEdge) {
  const img = await loadImageElement(src);
  if (!img) return '';
  const natW = img.naturalWidth || 900;
  const natH = img.naturalHeight || 1200;
  const ratio = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(natW, natH)) : 1;
  const w = Math.max(1, Math.round(natW * ratio));
  const h = Math.max(1, Math.round(natH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  // 优先 WebP 保持透明通道与小体积，若环境不支持自动回退 PNG
  const webp = canvas.toDataURL('image/webp', 0.86);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/png');
}

/**
 * 构建完全自包含、零外部依赖的离线单文件 HTML 预览包。
 * 收件人无需联网、无需任何服务，直接双击打开即可切换部件、并排对比方案、复制反馈与导出 PNG。
 */
export async function buildOfflineHtml(state, options = {}) {
  const maxEdge = options.maxEdge ?? STUDIO_CONFIG.offlineMaxEdge ?? 1200;

  const groupsPayload = [];
  for (const group of state.groups) {
    const optsPayload = [];
    for (const opt of group.options) {
      const dataUrl = await imageSrcToDataUrl(opt.src, maxEdge);
      optsPayload.push({
        id: opt.id,
        name: opt.name,
        src: dataUrl,
        dx: opt.dx || 0,
        dy: opt.dy || 0,
      });
    }
    groupsPayload.push({
      id: group.id,
      name: group.name,
      order: group.order,
      locked: Boolean(group.locked),
      options: optsPayload,
    });
  }

  const payload = {
    title: state.title || '搭配预览（离线包）',
    exportedAt: new Date().toISOString(),
    canvas: state.canvas,
    groups: groupsPayload,
    selection: state.selection,
    hiddenGroups: state.hiddenGroups,
    presets: state.presets,
    clientNote: state.clientNote || '',
  };

  const titleEscaped = escapeHtml(payload.title);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${titleEscaped} · 离线搭配预览</title>
  <style>
    :root {
      --bg: #f4f2ee;
      --panel: #ffffff;
      --ink: #1e222a;
      --muted: #69707d;
      --line: #e4e0d8;
      --accent: #2c4a6b;
      --accent-soft: #eaf0f6;
      --radius: 12px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif;
      color: var(--ink);
      background: var(--bg);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 20px;
      background: var(--panel);
      border-bottom: 1px solid var(--line);
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand h1 { margin: 0; font-size: 16px; font-weight: 700; }
    .badge {
      font-size: 12px;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-weight: 600;
    }
    .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button {
      border: 1px solid var(--line);
      background: #fff;
      color: var(--ink);
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 13px;
      cursor: pointer;
      transition: all .15s ease;
    }
    button:hover { border-color: #bfb8aa; background: #faf9f6; }
    button.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
    button.primary:hover { filter: brightness(1.08); }
    button.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); font-weight: 600; }
    main {
      flex: 1;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 370px;
      gap: 16px;
      padding: 16px;
      max-width: 1480px;
      width: 100%;
      margin: 0 auto;
    }
    @media (max-width: 900px) {
      main { grid-template-columns: 1fr; }
    }
    .stage-card, .panel-card {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .stage-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--line);
      font-size: 13px;
    }
    .stage-body {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      min-height: 480px;
      overflow: auto;
      background: #ece9e3;
    }
    #mainCanvas {
      max-width: 100%;
      max-height: 72vh;
      width: auto;
      height: auto;
      border-radius: 10px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, .12);
    }
    .compare-grid {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 14px;
      align-self: flex-start;
    }
    .compare-item {
      background: #fff;
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .compare-item canvas {
      width: 100%;
      height: auto;
      border-radius: 8px;
    }
    .compare-title { font-weight: 700; font-size: 14px; display: flex; justify-content: space-between; align-items: center; }
    .compare-meta { font-size: 12px; color: var(--muted); line-height: 1.5; }
    .diff-chip {
      display: inline-block;
      margin: 2px 4px 2px 0;
      padding: 2px 6px;
      border-radius: 6px;
      background: #fff4d6;
      color: #8a5300;
      font-size: 11px;
      font-weight: 600;
    }
    .panel-body { padding: 14px; overflow-y: auto; max-height: 78vh; display: flex; flex-direction: column; gap: 14px; }
    .group-box { border: 1px solid var(--line); border-radius: 10px; padding: 10px; background: #fcfbf9; }
    .group-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 8px; }
    .group-name { font-weight: 700; font-size: 13px; }
    .opt-list { display: flex; flex-wrap: wrap; gap: 6px; }
    .opt-btn { font-size: 12px; padding: 5px 9px; }
    textarea {
      width: 100%;
      min-height: 76px;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 8px 10px;
      font: inherit;
      font-size: 13px;
      resize: vertical;
    }
    .feedback-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
    .toast {
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      background: #1e222a;
      color: #fff;
      padding: 8px 16px;
      border-radius: 999px;
      font-size: 13px;
      opacity: 0;
      pointer-events: none;
      transition: opacity .2s ease;
    }
    .toast.show { opacity: 1; }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <h1>${titleEscaped}</h1>
      <span class="badge">离线单文件预览</span>
    </div>
    <div class="toolbar">
      <button id="btnSingle" class="active">单图预览</button>
      <button id="btnPresets">并排对比方案 (<span id="presetCount">0</span>)</button>
      <button id="btnSavePreset">存为新方案</button>
      <button id="btnExportPng" class="primary">导出当前 PNG</button>
    </div>
  </header>

  <main>
    <section class="stage-card">
      <div class="stage-bar">
        <div id="stageHint">点击右侧部件自由组合</div>
        <div class="toolbar">
          <button data-bg="checker" class="bg-btn active">透明格</button>
          <button data-bg="light" class="bg-btn">浅灰</button>
          <button data-bg="white" class="bg-btn">纯白</button>
          <button data-bg="dark" class="bg-btn">深灰</button>
        </div>
      </div>
      <div class="stage-body" id="stageBody">
        <canvas id="mainCanvas"></canvas>
      </div>
    </section>

    <aside class="panel-card">
      <div class="panel-body">
        <div id="groupsContainer"></div>
        <div class="group-box">
          <div class="group-head"><span class="group-name">反馈与备注</span></div>
          <textarea id="noteInput" placeholder="例如：喜欢这套衣服，头发换成方案 B 的双马尾…"></textarea>
          <div class="feedback-actions">
            <button id="btnCopyFeedback" class="primary">复制文字反馈</button>
          </div>
        </div>
      </div>
    </aside>
  </main>

  <div class="toast" id="toast"></div>

  <script id="offline-data" type="application/json">${safeJsonForScript(payload)}</script>
  <script>
    (function () {
      const DATA = JSON.parse(document.getElementById('offline-data').textContent);
      const state = {
        selection: Object.assign({}, DATA.selection || {}),
        hiddenGroups: (DATA.hiddenGroups || []).slice(),
        presets: (DATA.presets || []).slice(),
        note: DATA.clientNote || '',
        bg: 'checker',
        view: 'single',
        compareGroupId: null
      };
      const imgCache = new Map();

      function showToast(msg) {
        const el = document.getElementById('toast');
        el.textContent = msg;
        el.classList.add('show');
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
      }

      function loadImg(src) {
        if (!src) return Promise.resolve(null);
        if (imgCache.has(src)) return imgCache.get(src);
        const p = new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = src;
        });
        imgCache.set(src, p);
        return p;
      }

      function drawBg(ctx, w, h, bg) {
        if (bg === 'transparent') return;
        if (bg === 'white') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); return; }
        if (bg === 'light') { ctx.fillStyle = '#ebe8e2'; ctx.fillRect(0, 0, w, h); return; }
        if (bg === 'dark') { ctx.fillStyle = '#1f232b'; ctx.fillRect(0, 0, w, h); return; }
        const t = Math.max(12, Math.round(Math.min(w, h) / 48));
        ctx.fillStyle = '#f5f4f0';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#e4e2dc';
        for (let y = 0; y < h; y += t) {
          for (let x = 0; x < w; x += t) {
            if (((x / t) + (y / t)) % 2 === 0) ctx.fillRect(x, y, t, t);
          }
        }
      }

      async function renderToCanvas(canvas, selection, hiddenGroups, bg, scale) {
        const bw = DATA.canvas.width || 900;
        const bh = DATA.canvas.height || 1200;
        const w = Math.max(1, Math.round(bw * scale));
        const h = Math.max(1, Math.round(bh * scale));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        drawBg(ctx, w, h, bg);

        const hidden = new Set(hiddenGroups || []);
        const ordered = DATA.groups.slice().sort((a, b) => a.order - b.order);
        const layers = [];
        for (const g of ordered) {
          if (hidden.has(g.id)) continue;
          const opt = g.options.find((o) => o.id === selection[g.id]);
          if (opt) layers.push(opt);
        }
        const imgs = await Promise.all(layers.map((o) => loadImg(o.src)));
        layers.forEach((opt, i) => {
          const img = imgs[i];
          if (!img) return;
          const ratio = Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
          const dw = img.naturalWidth * ratio * scale;
          const dh = img.naturalHeight * ratio * scale;
          const x = (w - dw) / 2 + (opt.dx || 0) * scale;
          const y = (h - dh) / 2 + (opt.dy || 0) * scale;
          ctx.drawImage(img, x, y, dw, dh);
        });
      }

      async function renderStage() {
        const body = document.getElementById('stageBody');
        const hint = document.getElementById('stageHint');
        document.getElementById('presetCount').textContent = state.presets.length;
        document.getElementById('btnSingle').classList.toggle('active', state.view === 'single');
        document.getElementById('btnPresets').classList.toggle('active', state.view === 'presets');

        if (state.view === 'single') {
          hint.textContent = '单图预览 · 点击右侧部件自由切换';
          body.innerHTML = '<canvas id="mainCanvas"></canvas>';
          const canvas = document.getElementById('mainCanvas');
          await renderToCanvas(canvas, state.selection, state.hiddenGroups, state.bg, 1);
          return;
        }

        if (state.view === 'compare-group') {
          const group = DATA.groups.find((g) => g.id === state.compareGroupId);
          if (!group) { state.view = 'single'; return renderStage(); }
          hint.textContent = '单组对比：固定其他部件，对比「' + group.name + '」全部候选';
          const grid = document.createElement('div');
          grid.className = 'compare-grid';
          const candidates = group.options.concat([{ id: null, name: '（无 / 隐藏）' }]);
          for (const opt of candidates) {
            const card = document.createElement('div');
            card.className = 'compare-item';
            const c = document.createElement('canvas');
            const sel = Object.assign({}, state.selection, { [group.id]: opt.id });
            const hidden = state.hiddenGroups.filter((id) => id !== group.id);
            const title = document.createElement('div');
            title.className = 'compare-title';
            title.textContent = opt.name;
            const useBtn = document.createElement('button');
            useBtn.textContent = state.selection[group.id] === opt.id ? '当前已选' : '应用';
            if (state.selection[group.id] === opt.id) useBtn.className = 'active';
            useBtn.onclick = () => {
              state.selection[group.id] = opt.id;
              state.hiddenGroups = hidden;
              state.view = 'single';
              renderAll();
            };
            title.appendChild(useBtn);
            card.appendChild(c);
            card.appendChild(title);
            grid.appendChild(card);
            renderToCanvas(c, sel, hidden, state.bg, 0.45);
          }
          body.innerHTML = '';
          body.appendChild(grid);
          return;
        }

        hint.textContent = '方案并排对比（同尺寸展示，黄色标签为方案间差异部件）';
        if (state.presets.length === 0) {
          body.innerHTML = '<div style="color:#69707d">暂无已保存方案，点击右上角「存为新方案」即可开始对比。</div>';
          return;
        }
        const diffSet = new Set();
        if (state.presets.length > 1) {
          for (const g of DATA.groups) {
            const vals = new Set(state.presets.map((p) => (p.hiddenGroups || []).includes(g.id) ? '__H__' : (p.selection[g.id] || '__N__')));
            if (vals.size > 1) diffSet.add(g.id);
          }
        }
        const grid = document.createElement('div');
        grid.className = 'compare-grid';
        for (const preset of state.presets) {
          const card = document.createElement('div');
          card.className = 'compare-item';
          const c = document.createElement('canvas');
          const title = document.createElement('div');
          title.className = 'compare-title';
          title.textContent = preset.name;
          const applyBtn = document.createElement('button');
          applyBtn.textContent = '载入';
          applyBtn.onclick = () => {
            state.selection = Object.assign({}, preset.selection);
            state.hiddenGroups = (preset.hiddenGroups || []).slice();
            state.view = 'single';
            renderAll();
          };
          title.appendChild(applyBtn);

          const meta = document.createElement('div');
          meta.className = 'compare-meta';
          DATA.groups.forEach((g) => {
            if (!diffSet.has(g.id)) return;
            const opt = g.options.find((o) => o.id === preset.selection[g.id]);
            const chip = document.createElement('span');
            chip.className = 'diff-chip';
            chip.textContent = g.name + '：' + (opt ? opt.name : '无');
            meta.appendChild(chip);
          });
          if (preset.note) {
            const p = document.createElement('div');
            p.textContent = preset.note;
            meta.appendChild(p);
          }

          card.appendChild(c);
          card.appendChild(title);
          card.appendChild(meta);
          grid.appendChild(card);
          renderToCanvas(c, preset.selection, preset.hiddenGroups, state.bg, 0.45);
        }
        body.innerHTML = '';
        body.appendChild(grid);
      }

      function renderControls() {
        const container = document.getElementById('groupsContainer');
        container.innerHTML = '';
        const visualGroups = DATA.groups.slice().sort((a, b) => b.order - a.order);

        for (const group of visualGroups) {
          const box = document.createElement('div');
          box.className = 'group-box';
          const isHidden = state.hiddenGroups.includes(group.id);

          const head = document.createElement('div');
          head.className = 'group-head';
          const nameEl = document.createElement('span');
          nameEl.className = 'group-name';
          nameEl.textContent = group.name;

          const acts = document.createElement('div');
          acts.style.display = 'flex';
          acts.style.gap = '4px';

          const cmpBtn = document.createElement('button');
          cmpBtn.className = 'opt-btn';
          cmpBtn.textContent = '展开对比';
          cmpBtn.onclick = () => {
            state.view = 'compare-group';
            state.compareGroupId = group.id;
            renderStage();
          };

          const eyeBtn = document.createElement('button');
          eyeBtn.className = 'opt-btn';
          eyeBtn.textContent = isHidden ? '已隐藏' : '显示中';
          eyeBtn.onclick = () => {
            if (isHidden) state.hiddenGroups = state.hiddenGroups.filter((id) => id !== group.id);
            else state.hiddenGroups.push(group.id);
            renderAll();
          };

          acts.appendChild(cmpBtn);
          acts.appendChild(eyeBtn);
          head.appendChild(nameEl);
          head.appendChild(acts);

          const list = document.createElement('div');
          list.className = 'opt-list';

          const noneBtn = document.createElement('button');
          noneBtn.className = 'opt-btn' + (!state.selection[group.id] ? ' active' : '');
          noneBtn.textContent = '无';
          noneBtn.onclick = () => { state.selection[group.id] = null; renderAll(); };
          list.appendChild(noneBtn);

          for (const opt of group.options) {
            const btn = document.createElement('button');
            btn.className = 'opt-btn' + (state.selection[group.id] === opt.id ? ' active' : '');
            btn.textContent = opt.name;
            btn.onclick = () => {
              state.selection[group.id] = opt.id;
              state.hiddenGroups = state.hiddenGroups.filter((id) => id !== group.id);
              renderAll();
            };
            list.appendChild(btn);
          }

          box.appendChild(head);
          box.appendChild(list);
          container.appendChild(box);
        }
      }

      function renderAll() {
        renderControls();
        renderStage();
      }

      const noteInput = document.getElementById('noteInput');
      noteInput.value = state.note;
      noteInput.addEventListener('input', () => { state.note = noteInput.value; });

      document.getElementById('btnSingle').onclick = () => { state.view = 'single'; renderStage(); };
      document.getElementById('btnPresets').onclick = () => { state.view = 'presets'; renderStage(); };
      document.getElementById('btnSavePreset').onclick = () => {
        const idx = state.presets.length;
        const letter = idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
        state.presets.push({
          id: 'p_' + Date.now(),
          name: '方案 ' + letter,
          note: state.note.trim(),
          selection: Object.assign({}, state.selection),
          hiddenGroups: state.hiddenGroups.slice()
        });
        showToast('已保存为方案 ' + letter);
        renderStage();
      };

      document.querySelectorAll('.bg-btn').forEach((btn) => {
        btn.onclick = () => {
          state.bg = btn.dataset.bg;
          document.querySelectorAll('.bg-btn').forEach((b) => b.classList.toggle('active', b === btn));
          renderStage();
        };
      });

      document.getElementById('btnCopyFeedback').onclick = async () => {
        const lines = ['【搭配反馈】' + DATA.title, '────────────────'];
        DATA.groups.forEach((g) => {
          const opt = g.options.find((o) => o.id === state.selection[g.id]);
          const hidden = state.hiddenGroups.includes(g.id);
          lines.push('- ' + g.name + '：' + (opt ? opt.name : '（无）') + (hidden ? ' [已隐藏]' : ''));
        });
        lines.push('────────────────');
        lines.push('备注：' + (state.note.trim() || '（无补充备注）'));
        const text = lines.join('\\n');
        try {
          await navigator.clipboard.writeText(text);
          showToast('已复制结构化反馈，可直接粘贴发给画师');
        } catch {
          window.prompt('复制下方反馈文本：', text);
        }
      };

      document.getElementById('btnExportPng').onclick = async () => {
        const c = document.createElement('canvas');
        const exportBg = state.bg === 'checker' ? 'transparent' : state.bg;
        await renderToCanvas(c, state.selection, state.hiddenGroups, exportBg, 1);
        const a = document.createElement('a');
        a.href = c.toDataURL('image/png');
        a.download = (DATA.title || 'preview') + '.png';
        a.click();
      };

      window.__OFFLINE_PREVIEW__ = {
        getTitle: () => DATA.title,
        getGroupCount: () => DATA.groups.length,
        getPresetCount: () => state.presets.length
      };

      renderAll();
    })();
  </script>
</body>
</html>`;
}

/**
 * 构建离线单文件 HTML 并触发浏览器下载。
 */
export async function downloadOfflineHtml(state, filename) {
  const html = await buildOfflineHtml(state);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (filename || `${state.title || '搭配预览'}-离线包.html`).replace(/[\\/:*?"<>|]/g, '_');
  a.href = url;
  a.download = safeName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { html, filename: safeName, sizeBytes: blob.size };
}
