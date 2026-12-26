import { base64UrlToBytes, bytesToBase64Url } from './pack-format.js?v=cbac1bf59a18';

function cloneSelection(sel) {
  return { ...(sel || {}) };
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * 创建搭配预览台的响应式状态容器。
 */
export function createStudioStore(initial = {}) {
  let state = {
    mode: initial.mode || 'workbench', // 'workbench' | 'share'
    packCode: initial.packCode || null,
    accessKey: initial.accessKey || null,
    packBaseOverride: initial.packBaseOverride || null,
    title: initial.title || '未命名搭配方案',
    watermarkApplied: false,
    canvas: { width: 900, height: 1200 },
    groups: [],
    selection: {},
    hiddenGroups: [],
    presets: [],
    clientNote: '',
    restoredFromLink: false,
    canvasBg: 'checker', // 'checker' | 'light' | 'white' | 'dark'
    zoom: 1,
    viewMode: 'single', // 'single' | 'compare-presets' | 'compare-group'
    compareGroupId: null,
    activeTab: 'layers', // 'layers' | 'presets' | 'feedback'
    activeGroupId: null,
  };

  const listeners = new Set();

  function emit() {
    for (const fn of listeners) {
      fn(state);
    }
  }

  function update(mutator) {
    state = mutator(state);
    emit();
  }

  return {
    getState() {
      return state;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    loadProject(projectData) {
      const sortedGroups = [...(projectData.groups || [])]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((g, idx) => ({
          id: g.id || `g_${idx + 1}`,
          name: g.name || `分组 ${idx + 1}`,
          order: idx + 1,
          visible: g.visible !== false,
          locked: Boolean(g.locked),
          defaultOptionId: g.defaultOptionId ?? g.options?.[0]?.id ?? null,
          options: (g.options || []).map((o, oIdx) => ({
            id: o.id || `${g.id || `g_${idx + 1}`}_o_${oIdx + 1}`,
            name: o.name || `部件 ${oIdx + 1}`,
            src: o.src,
            mime: o.mime || 'image/webp',
            width: o.width || projectData.canvas?.width || 900,
            height: o.height || projectData.canvas?.height || 1200,
            dx: Number(o.dx || 0),
            dy: Number(o.dy || 0),
          })),
        }));

      const selection = {};
      const hiddenGroups = [];
      for (const group of sortedGroups) {
        selection[group.id] = group.defaultOptionId ?? group.options[0]?.id ?? null;
        if (!group.visible) hiddenGroups.push(group.id);
      }

      const presets = (projectData.presets || []).map((p, idx) => ({
        id: p.id || `preset_${idx + 1}`,
        name: p.name || `方案 ${String.fromCharCode(65 + idx)}`,
        note: p.note || '',
        selection: { ...selection, ...(p.selection || {}) },
        hiddenGroups: Array.isArray(p.hiddenGroups) ? [...p.hiddenGroups] : [],
      }));

      update((prev) => ({
        ...prev,
        mode: projectData.mode ?? prev.mode,
        packCode: projectData.packCode !== undefined ? projectData.packCode : prev.packCode,
        accessKey: projectData.accessKey !== undefined ? projectData.accessKey : prev.accessKey,
        packBaseOverride:
          projectData.packBaseOverride !== undefined
            ? projectData.packBaseOverride
            : prev.packBaseOverride,
        title: projectData.title || prev.title,
        watermarkApplied: Boolean(projectData.watermarkApplied),
        canvas: {
          width: projectData.canvas?.width || 900,
          height: projectData.canvas?.height || 1200,
        },
        groups: sortedGroups,
        selection: projectData.selection ? { ...selection, ...projectData.selection } : selection,
        hiddenGroups: Array.isArray(projectData.hiddenGroups)
          ? [...projectData.hiddenGroups]
          : hiddenGroups,
        presets,
        clientNote: projectData.clientNote ?? '',
        watermarkText: projectData.watermarkText || '',
        feedbackToken: projectData.feedbackToken || '',
        version: projectData.version || 0,
        activeTab: 'layers',
        restoredFromLink: Boolean(projectData.restoredFromLink),
        viewMode: 'single',
        compareGroupId: sortedGroups[0]?.id ?? null,
        activeGroupId: sortedGroups[sortedGroups.length - 1]?.id ?? null,
      }));
    },

    applyDecodedLinkState(decoded) {
      if (!decoded) return;
      update((prev) => ({
        ...prev,
        canvasBg: decoded.canvasBg ?? prev.canvasBg,
        groups: decoded.offsets ? prev.groups.map((g, i) => {
          const offset = decoded.offsets[i];
          if (!Array.isArray(offset) || offset.length !== 2 || !offset.every(Number.isFinite)) return g;
          const [dx, dy] = offset;
          return { ...g, options: g.options.map(o =>
            o.id === decoded.selection[g.id] ? { ...o, dx, dy } : o) };
        }) : prev.groups,
        selection: { ...prev.selection, ...decoded.selection },
        hiddenGroups: [...decoded.hiddenGroups],
        clientNote: decoded.note || prev.clientNote,
        restoredFromLink: true,
      }));
    },

    selectOption(groupId, optionId) {
      update((prev) => ({
        ...prev,
        selection: {
          ...prev.selection,
          [groupId]: optionId,
        },
      }));
    },

    cycleUnlockedGroup(groupId, step = 1) {
      const group = state.groups.find((g) => g.id === groupId);
      if (!group || group.locked || group.options.length === 0) return;
      const choices = [...group.options.map((o) => o.id), null];
      const current = state.selection[groupId] ?? null;
      const curIdx = choices.indexOf(current);
      const nextIdx = (curIdx + step + choices.length) % choices.length;
      this.selectOption(groupId, choices[nextIdx]);
    },

    toggleGroupVisible(groupId) {
      update((prev) => {
        const exists = prev.hiddenGroups.includes(groupId);
        const hiddenGroups = exists
          ? prev.hiddenGroups.filter((id) => id !== groupId)
          : [...prev.hiddenGroups, groupId];
        return { ...prev, hiddenGroups };
      });
    },

    toggleGroupLocked(groupId) {
      update((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === groupId ? { ...g, locked: !g.locked } : g,
        ),
      }));
    },

    moveGroupOrder(groupId, delta) {
      update((prev) => {
        const idx = prev.groups.findIndex((g) => g.id === groupId);
        const targetIdx = idx + delta;
        if (idx < 0 || targetIdx < 0 || targetIdx >= prev.groups.length) return prev;
        const nextGroups = [...prev.groups];
        const [moved] = nextGroups.splice(idx, 1);
        nextGroups.splice(targetIdx, 0, moved);
        return {
          ...prev,
          groups: nextGroups.map((g, i) => ({ ...g, order: i + 1 })),
        };
      });
    },

    setOptionOffset(groupId, optionId, dx, dy) {
      const safeDx = Number.isFinite(Number(dx)) ? Math.round(Number(dx)) : 0;
      const safeDy = Number.isFinite(Number(dy)) ? Math.round(Number(dy)) : 0;
      update((prev) => ({
        ...prev,
        groups: prev.groups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            options: g.options.map((o) =>
              o.id === optionId ? { ...o, dx: safeDx, dy: safeDy } : o,
            ),
          };
        }),
      }));
    },

    addGroup(name) {
      const groupId = makeId('g');
      const cleanName = (name || '').trim() || `新分组 ${state.groups.length + 1}`;
      update((prev) => ({
        ...prev,
        groups: [
          ...prev.groups,
          {
            id: groupId,
            name: cleanName,
            order: prev.groups.length + 1,
            visible: true,
            locked: false,
            defaultOptionId: null,
            options: [],
          },
        ],
        selection: { ...prev.selection, [groupId]: null },
        activeGroupId: groupId,
      }));
      return groupId;
    },

    addOptionsToGroup(groupId, newOptions, canvasHint) {
      if (!newOptions || newOptions.length === 0) return;
      update((prev) => {
        const nextGroups = prev.groups.map((g) => {
          if (g.id !== groupId) return g;
          const merged = [...g.options, ...newOptions];
          return {
            ...g,
            defaultOptionId: g.defaultOptionId || merged[0]?.id || null,
            options: merged,
          };
        });
        const nextSelection = { ...prev.selection };
        if (!nextSelection[groupId]) {
          nextSelection[groupId] = newOptions[0].id;
        }
        const shouldAdoptCanvas = prev.groups.every((g) => g.options.length === 0) && canvasHint;
        return {
          ...prev,
          canvas: shouldAdoptCanvas
            ? { width: canvasHint.width, height: canvasHint.height }
            : prev.canvas,
          groups: nextGroups,
          selection: nextSelection,
        };
      });
    },

    replaceOption(groupId, optionId, image) {
      update((prev) => ({
        ...prev,
        groups: prev.groups.map((g) => g.id !== groupId ? g : {
          ...g,
          options: g.options.map((o) => o.id === optionId
            ? { ...o, src: image.src, width: image.width, height: image.height, mime: image.mime }
            : o),
        }),
      }));
    },

    removeGroup(groupId) {
      update((prev) => {
        const nextGroups = prev.groups
          .filter((g) => g.id !== groupId)
          .map((g, idx) => ({ ...g, order: idx + 1 }));
        const nextSelection = { ...prev.selection };
        delete nextSelection[groupId];
        return {
          ...prev,
          groups: nextGroups,
          selection: nextSelection,
          hiddenGroups: prev.hiddenGroups.filter((id) => id !== groupId),
          compareGroupId: prev.compareGroupId === groupId ? nextGroups[0]?.id ?? null : prev.compareGroupId,
          activeGroupId: prev.activeGroupId === groupId ? nextGroups[nextGroups.length - 1]?.id ?? null : prev.activeGroupId,
        };
      });
    },

    savePreset(name, note) {
      const idx = state.presets.length;
      const letter = idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
      const preset = {
        id: makeId('preset'),
        name: (name || '').trim() || `方案 ${letter}`,
        note: (note ?? state.clientNote ?? '').trim(),
        selection: cloneSelection(state.selection),
        hiddenGroups: [...state.hiddenGroups],
      };
      update((prev) => ({
        ...prev,
        presets: [...prev.presets, preset],
      }));
      return preset;
    },

    applyPreset(presetId) {
      const preset = state.presets.find((p) => p.id === presetId);
      if (!preset) return;
      update((prev) => ({
        ...prev,
        selection: { ...prev.selection, ...preset.selection },
        hiddenGroups: [...(preset.hiddenGroups || [])],
        viewMode: 'single',
      }));
    },

    deletePreset(presetId) {
      update((prev) => ({
        ...prev,
        presets: prev.presets.filter((p) => p.id !== presetId),
      }));
    },

    updatePreset(presetId, patch) {
      update((prev) => ({
        ...prev,
        presets: prev.presets.map((p) => (p.id === presetId ? { ...p, ...patch } : p)),
      }));
    },

    setTitle(title) {
      update((prev) => ({ ...prev, title: (title || '').trim() || '未命名搭配方案' }));
    },

    setClientNote(note) {
      update((prev) => ({ ...prev, clientNote: note }));
    },

    setCanvasBg(canvasBg) {
      update((prev) => ({ ...prev, canvasBg }));
    },

    setZoom(zoom) {
      const clamped = Math.max(0.5, Math.min(2, Math.round(zoom * 100) / 100));
      update((prev) => ({ ...prev, zoom: clamped }));
    },

    setViewMode(viewMode, compareGroupId = null) {
      update((prev) => ({
        ...prev,
        viewMode,
        compareGroupId: compareGroupId ?? prev.compareGroupId ?? prev.groups[0]?.id ?? null,
      }));
    },

    setActiveTab(activeTab) {
      update((prev) => ({ ...prev, activeTab }));
    },

    setActiveGroup(activeGroupId) {
      update((prev) => ({ ...prev, activeGroupId }));
    },

    dismissRestoredBanner() {
      update((prev) => ({ ...prev, restoredFromLink: false }));
    },
  };
}

/**
 * 将当前搭配（选中部件序号、隐藏组序号及可选短备注）编码为紧凑 URL 安全字符串。
 */
export function encodeSelectionState(state, { feedback = false } = {}) {
  const s = state.groups.map((g) => {
    const selectedId = state.selection[g.id];
    if (!selectedId) return -1;
    return g.options.findIndex((o) => o.id === selectedId);
  });
  const h = [];
  state.groups.forEach((g, idx) => {
    if (state.hiddenGroups.includes(g.id)) h.push(idx);
  });
  const payload = { v: 1, s };
  if (h.length > 0) payload.h = h;
  if (feedback) {
    // Feedback already carries the full note separately. Keep the exact layout,
    // including a client resetting a non-zero published offset back to zero.
    payload.bg = state.canvasBg;
    payload.xy = state.groups.map((group, i) => {
      const option = group.options[s[i]];
      return option ? [option.dx, option.dy] : null;
    });
  } else {
    const trimmedNote = (state.clientNote || '').trim();
    if (trimmedNote) payload.n = trimmedNote.slice(0, 300);
  }

  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(bytes);
}

/**
 * 从 URL `s` 参数解码出搭配选择与备注，并映射到当前项目的分组/部件 ID。
 */
export function decodeSelectionState(encoded, project) {
  if (!encoded || !project || !Array.isArray(project.groups)) return null;
  try {
    const bytes = base64UrlToBytes(encoded);
    const payload = JSON.parse(new TextDecoder('utf-8').decode(bytes));
    if (!payload || !Array.isArray(payload.s)) return null;

    const selection = {};
    project.groups.forEach((g, idx) => {
      const optIdx = payload.s[idx];
      if (optIdx === -1) {
        selection[g.id] = null;
      } else if (typeof optIdx === 'number' && g.options[optIdx]) {
        selection[g.id] = g.options[optIdx].id;
      } else {
        selection[g.id] = g.defaultOptionId ?? g.options[0]?.id ?? null;
      }
    });

    const hiddenGroups = [];
    if (Array.isArray(payload.h)) {
      for (const gIdx of payload.h) {
        if (project.groups[gIdx]) hiddenGroups.push(project.groups[gIdx].id);
      }
    }

    return {
      selection,
      hiddenGroups,
      offsets: Array.isArray(payload.xy) ? payload.xy : null,
      canvasBg: ['checker', 'light', 'white', 'dark'].includes(payload.bg) ? payload.bg : null,
      note: typeof payload.n === 'string' ? payload.n : '',
    };
  } catch {
    return null;
  }
}

/**
 * 拼装可 100% 还原画面的状态分享链接（?p=...&s=...#k=...）。
 */
export function buildShareStateUrl(pageUrl, state) {
  if (!state.packCode) return '';
  const pages = globalThis.document?.documentElement.dataset.previewOrigin;
  const url = pages && state.version && !state.packBaseOverride
    ? new URL('/preview/', pages) : new URL(pageUrl);
  url.searchParams.set('p', state.packCode);
  if (state.packBaseOverride) {
    url.searchParams.set('base', state.packBaseOverride);
  }
  // 云端链接把备注留在片段里，并记录版本，避免改稿后套用错误的部件序号。
  if (state.version) {
    if (!state.packBaseOverride) url.searchParams.delete('base');
    url.searchParams.delete('s');
    url.hash = new URLSearchParams({ k: state.accessKey, v: state.version, s: encodeSelectionState(state) });
    return url.toString();
  }
  url.searchParams.set('s', encodeSelectionState(state));
  if (state.accessKey) {
    url.hash = `k=${encodeURIComponent(state.accessKey)}`;
  } else {
    url.hash = '';
  }
  return url.toString();
}

/**
 * 生成结构化的甲方反馈文本，可直接复制发给插画师。
 */
export function buildFeedbackText(state, shareUrl = '') {
  const lines = [];
  lines.push(`【搭配反馈】${state.title}`);
  lines.push('────────────────');
  for (const group of state.groups) {
    const isHidden = state.hiddenGroups.includes(group.id);
    const selectedId = state.selection[group.id];
    const opt = group.options.find((o) => o.id === selectedId);
    let label = opt ? opt.name : '（无）';
    if (isHidden) label += ' [已隐藏]';
    lines.push(`- ${group.name}：${label}`);
  }
  const note = (state.clientNote || '').trim();
  lines.push('────────────────');
  lines.push(`备注：${note || '（无补充备注）'}`);
  if (shareUrl) {
    lines.push(`还原链接：${shareUrl}`);
  }
  return lines.join('\n');
}
