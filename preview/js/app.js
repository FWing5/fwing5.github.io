import { STUDIO_CONFIG } from '../config.js?v=67d6716494e6';
import {
  buildFeedbackText,
  buildShareStateUrl,
  createStudioStore,
  decodeSelectionState,
} from './state.js?v=67d6716494e6';
import {
  exportCompositePng,
  findSelectionDifferences,
  renderCompositeToCanvas,
  releaseImage,
} from './renderer.js?v=67d6716494e6';
import {
  fetchAndDecryptPack,
  droppedFiles,
  filesToGroupOptions,
  importFilesAsProject,
} from './loader.js?v=67d6716494e6';
import { buildOfflineHtml, downloadOfflineHtml } from './offline-exporter.js?v=67d6716494e6';
import { initFeedback } from './feedback.js?v=67d6716494e6';

const viewerOnly = Boolean(STUDIO_CONFIG.apiBaseUrl);
const store = createStudioStore(viewerOnly ? { mode: 'share' } : {});
let activeRevokeFn = null;
let pendingUploadGroupId = null;
let pendingReplacement = null;
let cloud = null;
let expandedOffsetGroups = new Set();
let toastTimer = null;

function $(id) {
  return document.getElementById(id);
}

function showToast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function parseUrlParams() {
  const url = new URL(window.location.href);
  const packCode = url.searchParams.get('p')?.trim() || '';
  const baseOverride = viewerOnly ? '' : url.searchParams.get('base')?.trim() || '';

  const rawHash = (url.hash || '').replace(/^#/, '');
  const hashParams = new URLSearchParams(rawHash);
  const stateParam = hashParams.get('s') || url.searchParams.get('s')?.trim() || '';
  const keyFromHash = hashParams.get('k')?.trim() || '';

  return {
    packCode,
    stateParam,
    baseOverride,
    keyFromHash,
  };
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    document.execCommand('copy');
    document.body.removeChild(helper);
    showToast(successMsg);
  }
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function setLoading(visible, text = '正在拉取并本地解密素材包…') {
  $('loadingText').textContent = text;
  $('loadingView').classList.toggle('hidden', !visible);
}

function showUnlockScreen(packCode, errorMessage = '') {
  $('unlockPackCode').textContent = packCode;
  const errEl = $('unlockError');
  if (errorMessage) {
    errEl.textContent = errorMessage;
    errEl.classList.remove('hidden');
  } else {
    errEl.classList.add('hidden');
  }
  $('unlockView').classList.remove('hidden');
  setTimeout(() => $('unlockKeyInput').focus(), 40);
}

function hideUnlockScreen() {
  $('unlockView').classList.add('hidden');
}

function replaceProject(project, revokeAll = null) {
  if (activeRevokeFn) activeRevokeFn();
  for (const group of store.getState().groups) {
    for (const opt of group.options) releaseImage(opt.src);
  }
  activeRevokeFn = revokeAll;
  expandedOffsetGroups.clear();
  store.loadProject(project);
  if (viewerOnly) document.documentElement.classList.add('viewer-ready');
}

function importProject(project) {
  if (cloud && !cloud.canReplace()) {
    for (const g of project.groups) for (const opt of g.options) releaseImage(opt.src);
    return false;
  }
  cloud?.reset();
  replaceProject(project);
  return true;
}

async function loadEncryptedPack(packCode, accessKey, stateParam, baseOverride) {
  hideUnlockScreen();
  setLoading(true, '正在下载并本地解密素材包…');
  try {
    const { project, revokeAll } = await fetchAndDecryptPack(packCode, accessKey, baseOverride);
    replaceProject(project, revokeAll);
    const params = new URLSearchParams(location.hash.slice(1));
    const stale = project.version && params.has('v') && Number(params.get('v')) !== project.version;
    if (stateParam && !stale) {
      const decoded = decodeSelectionState(stateParam, store.getState());
      if (decoded) {
        store.applyDecodedLinkState(decoded);
      }
    }

    // 同步 URL hash 方便刷新或分享当前搭配链接
    const url = new URL(window.location.href);
    params.set('k', accessKey);
    url.hash = params.toString();
    window.history.replaceState(null, '', url.toString());

    setLoading(false);
    document.title = `${project.title} · 搭配预览台`;
    showToast(stale ? '项目已更新，旧搭配未套用。已载入最新版本。' : '解密完成，已载入搭配素材');
  } catch (err) {
    setLoading(false);
    showUnlockScreen(packCode, err.message || '解密失败，请检查访问码。');
  }
}

function renderTopbar(state) {
  const isShare = state.mode === 'share';
  const titleInput = $('projectTitleInput');
  if (document.activeElement !== titleInput) {
    titleInput.value = state.title;
  }
  titleInput.readOnly = isShare;

  const modeBadge = $('modeBadge');
  modeBadge.textContent = isShare ? '加密预览' : '本地工作台';
  $('watermarkBadge').classList.toggle('hidden', !state.watermarkApplied);

  document.querySelectorAll('.workbench-only').forEach((el) => {
    el.classList.toggle('hidden', isShare);
  });
  document.querySelectorAll('.share-only').forEach((el) => {
    el.classList.toggle('hidden', !isShare);
  });

  $('presetCountTop').textContent = String(state.presets.length);
  if (!viewerOnly) $('presetCountTab').textContent = String(state.presets.length);

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.viewMode);
    btn.setAttribute('aria-pressed', String(btn.dataset.view === state.viewMode));
  });

  const restoredBanner = $('restoredBanner');
  restoredBanner.classList.toggle('hidden', !state.restoredFromLink);
  $('restoredNotePreview').textContent = state.clientNote
    ? `备注：「${state.clientNote}」`
    : '已按链接还原所有分组选项';
}

function renderTabs(state) {
  document.querySelectorAll('.side-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.tab === state.activeTab);
  });
  $('tabLayers').classList.toggle('hidden', state.activeTab !== 'layers');
  $('tabPresets').classList.toggle('hidden', state.activeTab !== 'presets');
  $('tabFeedback').classList.toggle('hidden', state.activeTab !== 'feedback');
}

function renderGroupsPanel(state) {
  const container = $('groupsList');
  container.innerHTML = '';

  if (state.groups.length === 0) {
    container.innerHTML = '<div class="preset-hint">尚未导入图层。点击左侧「选择图层文件夹」或上方「+ 新建分组」开始。</div>';
    return;
  }

  const isWorkbench = state.mode === 'workbench';
  // 自顶向下展示（视觉上靠前的图层在面板顶部，贴合绘画软件习惯）
  const visualGroups = [...state.groups].sort((a, b) => b.order - a.order);

  for (const group of visualGroups) {
    const isHidden = state.hiddenGroups.includes(group.id);
    const selectedId = state.selection[group.id];
    const selectedOpt = group.options.find((o) => o.id === selectedId) || null;
    const realIndex = state.groups.findIndex((g) => g.id === group.id);

    const card = document.createElement('div');
    card.className = 'group-card';
    if (isHidden) card.classList.add('is-hidden-group');
    if (group.locked) card.classList.add('is-locked-group');

    const head = document.createElement('div');
    head.className = 'group-head';

    const titleArea = document.createElement('div');
    titleArea.className = 'group-title-area';
    titleArea.innerHTML = `
      <span class="group-order-pill">L${group.order}</span>
      <span class="group-name"></span>
      <span class="group-current-label"></span>
    `;
    titleArea.querySelector('.group-name').textContent = group.name;
    titleArea.querySelector('.group-current-label').textContent = isHidden
      ? '已隐藏'
      : (selectedOpt ? selectedOpt.name : '无');

    const tools = document.createElement('div');
    tools.className = 'group-tools';

    // 单组展开对比按钮
    const cmpBtn = document.createElement('button');
    cmpBtn.className = 'icon-btn';
    cmpBtn.title = `固定其他组，展开对比「${group.name}」`;
    cmpBtn.textContent = '对比';
    cmpBtn.onclick = () => store.setViewMode('compare-group', group.id);
    tools.appendChild(cmpBtn);

    // 锁定按钮
    const lockBtn = document.createElement('button');
    lockBtn.className = 'icon-btn' + (group.locked ? ' active' : '');
    lockBtn.title = group.locked ? '已锁定（随机/轮换时保持不变）' : '锁定该分组';
    lockBtn.textContent = group.locked ? '锁' : '未锁';
    lockBtn.onclick = () => store.toggleGroupLocked(group.id);
    tools.appendChild(lockBtn);

    // 显隐按钮
    const visBtn = document.createElement('button');
    visBtn.className = 'icon-btn' + (isHidden ? ' active' : '');
    visBtn.title = isHidden ? '点击显示该分组' : '点击隐藏该分组';
    visBtn.textContent = isHidden ? '隐' : '显';
    visBtn.onclick = () => store.toggleGroupVisible(group.id);
    tools.appendChild(visBtn);

    // 偏移微调折叠按钮
    const offsetBtn = document.createElement('button');
    offsetBtn.className = 'icon-btn' + (expandedOffsetGroups.has(group.id) ? ' active' : '');
    offsetBtn.title = '微调当前选中部件的位置偏移';
    offsetBtn.textContent = '移';
    offsetBtn.onclick = () => {
      if (expandedOffsetGroups.has(group.id)) expandedOffsetGroups.delete(group.id);
      else expandedOffsetGroups.add(group.id);
      renderGroupsPanel(store.getState());
    };
    tools.appendChild(offsetBtn);

    if (isWorkbench) {
      const upBtn = document.createElement('button');
      upBtn.className = 'icon-btn';
      upBtn.title = '图层上移一层';
      upBtn.textContent = '↑';
      upBtn.disabled = realIndex >= state.groups.length - 1;
      upBtn.onclick = () => store.moveGroupOrder(group.id, 1);
      tools.appendChild(upBtn);

      const downBtn = document.createElement('button');
      downBtn.className = 'icon-btn';
      downBtn.title = '图层下移一层';
      downBtn.textContent = '↓';
      downBtn.disabled = realIndex <= 0;
      downBtn.onclick = () => store.moveGroupOrder(group.id, -1);
      tools.appendChild(downBtn);

      const addImgBtn = document.createElement('button');
      addImgBtn.className = 'icon-btn';
      addImgBtn.title = '向该分组追加本地图片';
      addImgBtn.textContent = '+图';
      addImgBtn.onclick = () => {
        pendingUploadGroupId = group.id;
        $('groupFilesInput').click();
      };
      tools.appendChild(addImgBtn);

      const delBtn = document.createElement('button');
      delBtn.className = 'icon-btn danger';
      delBtn.title = '删除分组';
      delBtn.textContent = '×';
      delBtn.onclick = () => store.removeGroup(group.id);
      tools.appendChild(delBtn);
    }

    head.appendChild(titleArea);
    head.appendChild(tools);
    card.appendChild(head);

    // 部件选项网格
    const optGrid = document.createElement('div');
    optGrid.className = 'options-grid';

    const noneBtn = document.createElement('button');
    noneBtn.className = 'opt-chip' + (!selectedId ? ' active' : '');
    noneBtn.textContent = '无';
    noneBtn.onclick = () => store.selectOption(group.id, null);
    optGrid.appendChild(noneBtn);

    for (const opt of group.options) {
      const chip = document.createElement('button');
      chip.className = 'opt-chip' + (selectedId === opt.id ? ' active' : '');
      chip.dataset.groupId = group.id;
      chip.dataset.optionId = opt.id;

      if (opt.src) {
        const thumb = document.createElement('img');
        thumb.className = 'opt-thumb';
        thumb.src = opt.src;
        thumb.alt = '';
        thumb.loading = 'lazy';
        chip.appendChild(thumb);
      }

      const label = document.createElement('span');
      label.textContent = opt.name;
      chip.appendChild(label);

      chip.onclick = () => {
        store.selectOption(group.id, opt.id);
        if (state.hiddenGroups.includes(group.id)) {
          store.toggleGroupVisible(group.id);
        }
      };
      optGrid.appendChild(chip);
    }

    card.appendChild(optGrid);

    if (isWorkbench && selectedOpt) {
      const replace = document.createElement('button');
      replace.className = 'btn-ghost-sm replace-layer';
      replace.textContent = '替换所选图片';
      replace.title = '保留部件名称、偏移和已存方案';
      replace.onclick = () => {
        pendingReplacement = { group, selectedOpt };
        $('replaceFileInput').click();
      };
      optGrid.appendChild(replace);
    }

    // 偏移微调行
    if (expandedOffsetGroups.has(group.id) && selectedOpt) {
      const row = document.createElement('div');
      row.className = 'offset-row';
      row.innerHTML = `
        <span>偏移(px)</span>
        <label>X <input type="number" class="offset-input" data-axis="x" value="${selectedOpt.dx || 0}" step="2" /></label>
        <label>Y <input type="number" class="offset-input" data-axis="y" value="${selectedOpt.dy || 0}" step="2" /></label>
        <button class="icon-btn" data-nudge="reset" title="归零">归零</button>
      `;
      const xInput = row.querySelector('[data-axis="x"]');
      const yInput = row.querySelector('[data-axis="y"]');
      xInput.onchange = () => store.setOptionOffset(group.id, selectedOpt.id, xInput.value, yInput.value);
      yInput.onchange = () => store.setOptionOffset(group.id, selectedOpt.id, xInput.value, yInput.value);
      row.querySelector('[data-nudge="reset"]').onclick = () => {
        store.setOptionOffset(group.id, selectedOpt.id, 0, 0);
      };
      card.appendChild(row);
    }

    container.appendChild(card);
  }
}

function renderPresetsPanel(state) {
  const list = $('presetsList');
  list.innerHTML = '';

  if (state.presets.length === 0) {
    list.innerHTML = '<div class="preset-hint">暂无保存方案。搭配好后点击上方「保存当前搭配」，即可作为方案 A/B/C 并排对比。</div>';
    return;
  }

  for (const preset of state.presets) {
    const item = document.createElement('div');
    item.className = 'preset-item';

    const head = document.createElement('div');
    head.className = 'preset-item-head';
    const title = document.createElement('span');
    title.className = 'preset-item-name';
    title.textContent = preset.name;

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '4px';

    const applyBtn = document.createElement('button');
    applyBtn.className = 'btn btn-sm';
    applyBtn.textContent = '载入';
    applyBtn.onclick = () => store.applyPreset(preset.id);

    const delBtn = document.createElement('button');
    delBtn.className = 'icon-btn danger';
    delBtn.title = '删除该方案';
    delBtn.textContent = '×';
    delBtn.onclick = () => store.deletePreset(preset.id);

    actions.appendChild(applyBtn);
    actions.appendChild(delBtn);
    head.appendChild(title);
    head.appendChild(actions);

    const summary = document.createElement('div');
    summary.className = 'preset-item-summary';
    const parts = state.groups.map((g) => {
      const opt = g.options.find((o) => o.id === preset.selection?.[g.id]);
      return `${g.name}:${opt ? opt.name : '无'}`;
    });
    summary.textContent = parts.join(' · ');

    item.appendChild(head);
    item.appendChild(summary);
    if (preset.note) {
      const noteEl = document.createElement('div');
      noteEl.className = 'preset-item-note';
      noteEl.textContent = preset.note;
      item.appendChild(noteEl);
    }
    list.appendChild(item);
  }
}

function renderFeedbackPanel(state) {
  const noteInput = $('clientNoteInput');
  if (document.activeElement !== noteInput) {
    noteInput.value = state.clientNote || '';
  }
  if (viewerOnly) return;

  const shareUrl = state.mode === 'share'
    ? buildShareStateUrl(window.location.href, state)
    : '';
  $('stateLinkOutput').value = shareUrl;
  $('feedbackTextPreview').textContent = buildFeedbackText(state, shareUrl);
}

let stageRenderToken = 0;

async function renderStage(state) {
  const token = ++stageRenderToken;
  const hasLayers = state.groups.some((g) => g.options.length > 0);

  $('emptyState').classList.toggle('hidden', hasLayers);
  $('singleStageWrap').classList.toggle('hidden', !hasLayers || state.viewMode !== 'single');
  $('compareGrid').classList.toggle('hidden', !hasLayers || state.viewMode === 'single');
  $('zoomControls').classList.toggle('hidden', !hasLayers || state.viewMode !== 'single');

  document.querySelectorAll('.bg-switcher .chip-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bg === state.canvasBg);
  });
  $('zoomLabel').textContent = `${Math.round(state.zoom * 100)}%`;

  // 单组对比下拉框
  const groupSelect = $('compareGroupSelect');
  groupSelect.classList.toggle('hidden', !hasLayers || state.viewMode !== 'compare-group');
  if (hasLayers && state.viewMode === 'compare-group') {
    groupSelect.innerHTML = '';
    for (const g of state.groups) {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = `对比分组：${g.name}（${g.options.length}项）`;
      opt.selected = g.id === state.compareGroupId;
      groupSelect.appendChild(opt);
    }
  }

  if (!hasLayers) {
    $('stageStatusText').textContent = '等待导入透明图层';
    return;
  }

  if (state.viewMode === 'single') {
    const visibleCount = state.groups.filter(
      (g) => !state.hiddenGroups.includes(g.id) && state.selection[g.id],
    ).length;
    $('stageStatusText').textContent = `画布 ${state.canvas.width}×${state.canvas.height} · 已叠加 ${visibleCount} 个图层`;
    const canvas = $('mainCanvas');
    canvas.style.transform = `scale(${state.zoom})`;
    await renderCompositeToCanvas(canvas, state, state.selection, state.hiddenGroups, {
      background: state.canvasBg,
      scale: 1,
    });
    return;
  }

  const grid = $('compareGrid');
  grid.innerHTML = '';

  if (state.viewMode === 'compare-group') {
    const group = state.groups.find((g) => g.id === state.compareGroupId) || state.groups[0];
    if (!group) return;
    $('stageStatusText').textContent = `单组对比：固定其他分组，并排查看「${group.name}」全部候选`;

    const candidates = [...group.options, { id: null, name: '（无 / 不佩戴）' }];
    for (const cand of candidates) {
      const card = document.createElement('div');
      card.className = 'compare-card';
      const isCurrent = (state.selection[group.id] ?? null) === cand.id;
      if (isCurrent) card.classList.add('is-current');

      const c = document.createElement('canvas');
      const head = document.createElement('div');
      head.className = 'compare-card-head';
      const title = document.createElement('span');
      title.className = 'compare-card-title';
      title.textContent = cand.name;

      const useBtn = document.createElement('button');
      useBtn.className = isCurrent ? 'btn btn-sm btn-accent-soft' : 'btn btn-sm';
      useBtn.textContent = isCurrent ? '当前已选' : '应用此项';
      useBtn.onclick = () => {
        store.selectOption(group.id, cand.id);
        if (state.hiddenGroups.includes(group.id)) store.toggleGroupVisible(group.id);
        store.setViewMode('single');
      };

      head.appendChild(title);
      head.appendChild(useBtn);
      card.appendChild(c);
      card.appendChild(head);
      grid.appendChild(card);

      const sel = { ...state.selection, [group.id]: cand.id };
      const hidden = state.hiddenGroups.filter((id) => id !== group.id);
      renderCompositeToCanvas(c, state, sel, hidden, {
        background: state.canvasBg,
        scale: 0.45,
      }).catch(() => {});
    }
    return;
  }

  // 多方案并排对比
  $('stageStatusText').textContent = viewerOnly
    ? `推荐方案 · 共 ${state.presets.length} 套（黄色标签为差异项）`
    : `方案并排对比 · 共 ${state.presets.length} 套方案（黄色标签为方案间差异项）`;
  if (state.presets.length === 0) {
    grid.innerHTML = viewerOnly
      ? '<div class="preset-hint">画师还没有添加推荐方案，可以先在单图预览中自由搭配。</div>'
      : '<div class="preset-hint">暂无已保存方案，点击右上角「存为方案」保存 2 套及以上搭配即可并排对比。</div>';
    return;
  }

  const diffGroupIds = findSelectionDifferences(state.presets, state.groups);
  for (const preset of state.presets) {
    if (token !== stageRenderToken) return;
    const card = document.createElement('div');
    card.className = 'compare-card';

    const c = document.createElement('canvas');
    const head = document.createElement('div');
    head.className = 'compare-card-head';
    const title = document.createElement('span');
    title.className = 'compare-card-title';
    title.textContent = preset.name;

    const applyBtn = document.createElement('button');
    applyBtn.className = 'btn btn-sm';
    applyBtn.textContent = viewerOnly ? '选用这套' : '载入到主画布';
    applyBtn.onclick = () => store.applyPreset(preset.id);

    head.appendChild(title);
    head.appendChild(applyBtn);

    const diffList = document.createElement('div');
    diffList.className = 'compare-diff-list';
    for (const g of state.groups) {
      if (!diffGroupIds.has(g.id)) continue;
      const isHidden = (preset.hiddenGroups || []).includes(g.id);
      const opt = g.options.find((o) => o.id === preset.selection?.[g.id]);
      const tag = document.createElement('span');
      tag.className = 'diff-tag';
      tag.textContent = `${g.name}：${isHidden ? '隐藏' : (opt ? opt.name : '无')}`;
      diffList.appendChild(tag);
    }

    card.appendChild(c);
    card.appendChild(head);
    if (diffList.childElementCount > 0) card.appendChild(diffList);
    if (preset.note) {
      const note = document.createElement('p');
      note.className = 'compare-card-note';
      note.textContent = preset.note;
      card.appendChild(note);
    }

    grid.appendChild(card);
    renderCompositeToCanvas(c, state, preset.selection, preset.hiddenGroups, {
      background: state.canvasBg,
      scale: 0.45,
    }).catch(() => {});
  }
}

const stageFields = ['groups', 'selection', 'hiddenGroups', 'presets', 'canvasBg', 'zoom', 'viewMode', 'compareGroupId'];
let lastStage;
function renderAll(state) {
  renderTopbar(state);
  if (!viewerOnly) {
    renderTabs(state);
    renderGroupsPanel(state);
    renderPresetsPanel(state);
  }
  renderFeedbackPanel(state);
  // Typing in the viewer dialog should not redraw the canvases.
  if (viewerOnly) {
    if (lastStage && stageFields.every(key => lastStage[key] === state[key])) return;
    lastStage = state;
  }
  renderStage(state);
}

function bindImportEvents() {
  // 本地导入文件夹
  const triggerFolderImport = () => $('folderInput').click();
  $('btnImportFolder').addEventListener('click', triggerFolderImport);
  $('btnImportFolderPanel').addEventListener('click', triggerFolderImport);
  $('btnEmptyImportFolder').addEventListener('click', triggerFolderImport);

  $('folderInput').addEventListener('change', async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      const project = await importFilesAsProject(files);
      if (!importProject(project)) return;
      showToast(`已导入 ${project.groups.length} 个图层分组`);
    } catch (err) {
      showToast(err.message || '导入文件夹失败');
    } finally {
      e.target.value = '';
    }
  });

  $('replaceFileInput').addEventListener('change', async (e) => {
    if (!pendingReplacement || !e.target.files?.length) return;
    const { group, selectedOpt } = pendingReplacement;
    try {
      const { options } = await filesToGroupOptions(e.target.files, group.id);
      if (!options.length) throw new Error('请选择 PNG、WebP 或 JPG 图片');
      store.replaceOption(group.id, selectedOpt.id, options[0]);
      releaseImage(selectedOpt.src);
      showToast('已替换图片，原名称、偏移和方案均已保留');
    } catch (err) {
      showToast(err.message);
    } finally {
      pendingReplacement = null;
      e.target.value = '';
    }
  });

  // 手动新建分组
  const handleAddGroup = () => {
    const name = window.prompt('请输入新分组名称（例如：发型、服装、配饰）', `分组 ${store.getState().groups.length + 1}`);
    if (name === null) return;
    const gid = store.addGroup(name);
    pendingUploadGroupId = gid;
    $('groupFilesInput').click();
  };
  $('btnAddGroupPanel').addEventListener('click', handleAddGroup);
  $('btnEmptyAddGroup').addEventListener('click', handleAddGroup);

  $('groupFilesInput').addEventListener('change', async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !pendingUploadGroupId) return;
    const group = store.getState().groups.find((g) => g.id === pendingUploadGroupId);
    const { options, firstDims } = await filesToGroupOptions(
      files,
      pendingUploadGroupId,
      group?.options.length || 0,
    );
    if (options.length > 0) {
      store.addOptionsToGroup(pendingUploadGroupId, options, firstDims);
      showToast(`已添加 ${options.length} 张素材`);
    }
    pendingUploadGroupId = null;
    e.target.value = '';
  });

  // 拖拽图片到舞台导入
  const dropzone = $('dropzone');
  const stageBody = $('stageBody');
  const onDragOver = (e) => {
    if (store.getState().mode !== 'workbench') return;
    e.preventDefault();
    dropzone.classList.add('drag-over');
  };
  const onDragLeave = () => dropzone.classList.remove('drag-over');
  const onDrop = async (e) => {
    if (store.getState().mode !== 'workbench') return;
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    try {
      const files = await droppedFiles(e.dataTransfer);
      if (!files.length) return;
      const state = store.getState();
      if (state.groups.length === 0 || files.some(f => f.webkitRelativePath)) {
        const project = await importFilesAsProject(files);
        if (!importProject(project)) return;
        showToast(`已导入 ${project.groups.length} 个图层分组`);
      } else {
        const targetGroup = state.groups[state.groups.length - 1];
        const { options, firstDims } = await filesToGroupOptions(
          files,
          targetGroup.id,
          targetGroup.options.length,
        );
        store.addOptionsToGroup(targetGroup.id, options, firstDims);
        showToast(`已追加 ${options.length} 张图片到「${targetGroup.name}」`);
      }
    } catch (err) {
      showToast(err.message || '拖入导入失败');
    }
  };
  stageBody.addEventListener('dragover', onDragOver);
  stageBody.addEventListener('dragleave', onDragLeave);
  stageBody.addEventListener('drop', onDrop);
}

function bindEvents() {
  // 标题修改
  $('projectTitleInput').addEventListener('change', (e) => {
    store.setTitle(e.target.value);
  });

  // 顶部视图切换
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.setViewMode(btn.dataset.view);
    });
  });

  // 侧边栏 Tab 切换
  document.querySelectorAll('.side-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      store.setActiveTab(tab.dataset.tab);
    });
  });

  // 画布底色切换
  document.querySelectorAll('.bg-switcher .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => store.setCanvasBg(btn.dataset.bg));
  });

  // 缩放
  $('btnZoomIn').addEventListener('click', () => store.setZoom(store.getState().zoom + 0.15));
  $('btnZoomOut').addEventListener('click', () => store.setZoom(store.getState().zoom - 0.15));
  $('btnZoomReset').addEventListener('click', () => store.setZoom(1));

  // 单组对比下拉
  $('compareGroupSelect').addEventListener('change', (e) => {
    store.setViewMode('compare-group', e.target.value);
  });

  // 随机未锁定分组
  $('btnShuffleUnlocked').addEventListener('click', () => {
    const s = store.getState();
    let changed = 0;
    for (const g of s.groups) {
      if (g.locked || g.options.length === 0) continue;
      const pick = g.options[Math.floor(Math.random() * g.options.length)];
      store.selectOption(g.id, pick.id);
      changed += 1;
    }
    showToast(changed > 0 ? '已为未锁定分组随机切换搭配' : '所有分组均已锁定');
  });

  // 甲方备注
  $('clientNoteInput').addEventListener('input', (e) => {
    store.setClientNote(e.target.value);
  });
  if (!viewerOnly) bindWorkbenchActions();
  bindExports();

  $('btnDismissRestored').addEventListener('click', () => store.dismissRestoredBanner());
  $('unlockForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { packCode, stateParam, baseOverride } = parseUrlParams();
    const key = $('unlockKeyInput').value.trim();
    if (!key) return;
    await loadEncryptedPack(packCode, key, stateParam, baseOverride);
  });
}

function bindWorkbenchActions() {
  bindImportEvents();
  // 保存方案
  $('btnSavePresetStage').addEventListener('click', () => {
    const preset = store.savePreset();
    showToast(`已保存「${preset.name}」`);
  });

  $('btnSavePresetPanel').addEventListener('click', () => {
    const input = $('presetNameInput');
    const preset = store.savePreset(input.value);
    input.value = '';
    showToast(`已保存「${preset.name}」`);
  });

  // 复制结构化反馈
  $('btnCopyFeedback').addEventListener('click', () => {
    const s = store.getState();
    const shareUrl = s.mode === 'share' ? buildShareStateUrl(window.location.href, s) : '';
    const text = buildFeedbackText(s, shareUrl);
    copyText(text, '已复制结构化文字反馈，可直接发给画师');
  });

  // 复制当前状态链接
  $('btnCopyStateLink').addEventListener('click', () => {
    const s = store.getState();
    const shareUrl = buildShareStateUrl(window.location.href, s);
    if (!shareUrl) {
      showToast('仅在线加密分享模式支持生成状态链接');
      return;
    }
    copyText(shareUrl, '已复制当前搭配状态链接，点开即可 100% 还原');
  });
}

function bindExports() {
  // 导出 PNG
  const handleExportPng = async () => {
    const s = store.getState();
    if (!s.groups.some((g) => g.options.length > 0)) {
      showToast('当前画布暂无图层可导出');
      return;
    }
    try {
      const blob = await exportCompositePng(s, s.selection, s.hiddenGroups, {
        background: s.canvasBg,
      });
      const safeName = `${s.title || 'preview'}-搭配预览.png`.replace(/[\\/:*?"<>|]/g, '_');
      triggerBlobDownload(blob, safeName);
      showToast('已导出当前合成 PNG');
    } catch (err) {
      showToast(`导出 PNG 失败：${err.message}`);
    }
  };
  $('btnExportPngTop').addEventListener('click', handleExportPng);
  $('btnExportPngSide')?.addEventListener('click', handleExportPng);

  // 导出离线单文件 HTML
  const handleExportOffline = async () => {
    const s = store.getState();
    if (!s.groups.some((g) => g.options.length > 0)) {
      showToast('请先导入或加载图层素材');
      return;
    }
    showToast('正在打包离线单文件 HTML…');
    try {
      const res = await downloadOfflineHtml(s);
      showToast(`已导出离线包（${(res.sizeBytes / 1024).toFixed(0)} KB），双击即可离线打开`);
    } catch (err) {
      showToast(`导出离线 HTML 失败：${err.message}`);
    }
  };
  $('btnExportOffline').addEventListener('click', handleExportOffline);
  $('btnExportOfflineSide')?.addEventListener('click', handleExportOffline);
}

async function bootStudio() {
  if (viewerOnly) {
    const { initViewer } = await import('./viewer.js?v=67d6716494e6');
    initViewer(store);
  }
  store.subscribe(renderAll);
  bindEvents();
  const hosted = document.documentElement.dataset.cloud === 'enabled';
  if (viewerOnly || hosted) initFeedback(store);
  if (hosted && !viewerOnly) {
    const { initCloud } = await import('./cloud-ui.js?v=67d6716494e6');
    cloud = initCloud({ store, replaceProject, toast: showToast });
  }

  // 暴露只读测试与调试接口（供端到端验证使用）
  if (!cloud && !viewerOnly) window.__PREVIEW_STUDIO__ = {
    getState: () => store.getState(),
    getMode: () => store.getState().mode,
    exportOfflineHtml: () => buildOfflineHtml(store.getState()),
    getShareStateUrl: () => buildShareStateUrl(window.location.href, store.getState()),
    getFeedbackText: () => {
      const s = store.getState();
      return buildFeedbackText(s, s.mode === 'share' ? buildShareStateUrl(window.location.href, s) : '');
    },
  };

  const { packCode, stateParam, baseOverride, keyFromHash } = parseUrlParams();
  if (viewerOnly && !/^[\w-]{22}$/.test(packCode)) {
    showShareEntry(Boolean(packCode));
    return;
  }
  renderAll(store.getState());

  if (packCode) {
    // Opening another link to the same project may change only the fragment.
    window.addEventListener('hashchange', () => location.reload());
    if (keyFromHash) {
      await loadEncryptedPack(packCode, keyFromHash, stateParam, baseOverride);
    } else {
      showUnlockScreen(packCode);
    }
  } else {
    document.title = `${STUDIO_CONFIG.defaultTitle} · 本地工作台`;
  }
}

function showShareEntry(invalid) {
  const entry = $('shareEntry');
  entry.hidden = false;
  const error = $('entryError');
  if (invalid) error.textContent = '分享编号不完整，请重新粘贴画师发来的链接。';
  $('entryForm').onsubmit = event => {
    event.preventDefault();
    const raw = $('entryLink').value.trim();
    // 仅提取分享参数，绝不跳转到粘贴的主机或使用链接中的素材库地址。
    let source;
    try { source = new URL(raw); } catch { /* 也接受仅项目编号。 */ }
    const id = source ? source.searchParams.get('p') : raw;
    if (!/^[\w-]{22}$/.test(id || '')) {
      error.textContent = '没有找到有效的分享编号，请检查链接是否完整。';
      return;
    }
    const target = new URL('./', location.href);
    target.searchParams.set('p', id);
    const fragment = new URLSearchParams(source?.hash.slice(1));
    const copy = new URLSearchParams();
    for (const name of ['k', 'v', 's']) {
      if (fragment.has(name)) copy.set(name, fragment.get(name));
    }
    target.hash = copy.toString();
    location.assign(target);
  };
}

bootStudio();
