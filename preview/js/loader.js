import { STUDIO_CONFIG } from '../config.js?v=1ed93c9882d2';
import { decryptPackBuffer } from './pack-format.js?v=1ed93c9882d2';

const collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });
const IMAGE_EXT_RE = /\.(png|webp|jpe?g)$/i;
// 仅缓存从加密包读出的预览图，避免把本地导入的原图误当成已处理预览。
const loadedPreviews = new Map();

export function loadedPreview(src) {
  return loadedPreviews.get(src);
}

export function parseFolderName(rawName, fallbackOrder = 999) {
  const clean = (rawName || '').trim();
  const match = clean.match(/^(\d+)[\s_.-]+(.+)$/);
  if (match) {
    return {
      order: Number.parseInt(match[1], 10),
      name: match[2].trim(),
    };
  }
  return {
    order: fallbackOrder,
    name: clean || '未命名分组',
  };
}

function stripExt(name) {
  return name.replace(/\.[^.]+$/, '');
}

/**
 * 根据配置与短码拼接 .enc 文件下载地址，严格限制短码格式防止路径穿越。
 */
export function resolvePackUrl(shortCode, overrideBase) {
  const cleanCode = (shortCode || '').trim();
  if (!/^[a-zA-Z0-9_-]{3,40}$/.test(cleanCode)) {
    const err = new Error('无效的素材包短码。');
    err.code = 'INVALID_CODE';
    throw err;
  }
  if (STUDIO_CONFIG.apiBaseUrl) {
    return new URL('packs/' + cleanCode + '.enc', STUDIO_CONFIG.apiBaseUrl).href;
  }
  const base = (overrideBase || STUDIO_CONFIG.packsBaseUrl || './packs').trim();
  const page = globalThis.location?.href || 'http://localhost/';
  const url = new URL(base, page);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && url.origin === new URL(page).origin))
      || url.username || url.password || url.search || url.hash) {
    throw new Error('素材包地址必须使用本站目录或 HTTPS 地址。');
  }
  return `${base.replace(/\/+$/, '')}/${cleanCode}.enc`;
}

/**
 * 拉取在线加密素材包并使用 Web Crypto API 在本地解密。
 */
export async function fetchAndDecryptPack(shortCode, accessKey, overrideBase) {
  const packUrl = resolvePackUrl(shortCode, overrideBase);
  let response;
  try {
    response = await fetch(packUrl, {
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      redirect: STUDIO_CONFIG.apiBaseUrl ? 'error' : 'follow',
    });
  } catch {
    const err = new Error('网络请求失败，无法下载加密素材包。');
    err.code = 'NETWORK_ERROR';
    throw err;
  }

  if (!response.ok) {
    const err = new Error(
      [404, 410].includes(response.status)
        ? '分享已停用、已过期或链接有误，请向画师确认。'
        : `下载素材包失败（HTTP ${response.status}）。`,
    );
    err.code = [404, 410].includes(response.status) ? 'NOT_FOUND' : 'HTTP_ERROR';
    throw err;
  }

  const result = await openCloudPack(await response.arrayBuffer(), accessKey);
  Object.assign(result.project, {
    mode: 'share',
    packCode: shortCode,
    accessKey,
    packBaseOverride: overrideBase || null,
    version: Number(response.headers.get('X-Studio-Version')) || 0,
  });
  return result;
}

/** 从云端历史版本或公开预览包恢复项目。默认使用独立的编辑模式。 */
export async function openCloudPack(arrayBuffer, accessKey) {
  const { manifest, assetBlobs } = await decryptPackBuffer(arrayBuffer, accessKey);

  const watermarkText = manifest.watermarkText || '';
  const objectUrls = [];
  const groups = (manifest.groups || []).map((g) => ({
    ...g,
    options: (g.options || []).map((o) => {
      const blob = assetBlobs.get(o.id);
      const src = blob ? URL.createObjectURL(blob) : '';
      if (src) {
        objectUrls.push(src);
        loadedPreviews.set(src, {
          blob, width: o.width, height: o.height, watermarkText,
          watermarkApplied: Boolean(manifest.watermarkApplied),
        });
      }
      return {
        ...o,
        src,
      };
    }),
  }));

  return {
    project: {
      mode: 'workbench',
      packCode: null,
      accessKey: null,
      packBaseOverride: null,
      feedbackToken: manifest.feedbackToken || '',
      watermarkText,
      title: manifest.title || STUDIO_CONFIG.defaultTitle,
      watermarkApplied: Boolean(manifest.watermarkApplied),
      canvas: manifest.canvas || { width: 900, height: 1200 },
      groups,
      selection: manifest.selection,
      hiddenGroups: manifest.hiddenGroups,
      presets: manifest.presets || [],
    },
    revokeAll() {
      for (const u of objectUrls) {
        loadedPreviews.delete(u);
        URL.revokeObjectURL(u);
      }
    },
  };
}

/** 拖入文件夹时保留与 webkitdirectory 相同的相对路径。 */
export async function droppedFiles(dataTransfer) {
  // 离开 drop 事件后浏览器会保护 dataTransfer，先同步取出全部入口。
  const entries = Array.from(dataTransfer?.items || [], (item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.some((entry) => entry.isDirectory)) return Array.from(dataTransfer?.files || []);

  const files = [];
  let visited = 0;
  async function visit(entry, parent = '') {
    if (++visited > 4096) throw new Error('目录过大，请只拖入当前项目的图层文件夹。');
    if (entry.name.startsWith('.')) return;
    const path = parent + entry.name;
    if (entry.isFile) {
      if (!IMAGE_EXT_RE.test(entry.name) && entry.name.toLowerCase() !== 'presets.json') return;
      const file = await new Promise((accept, reject) => entry.file(accept, reject));
      Object.defineProperty(file, 'webkitRelativePath', { value: path });
      files.push(file);
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      // Chromium 每批最多返回 100 项，只有空批次才表示读完。
      for (;;) {
        const batch = await new Promise((accept, reject) => reader.readEntries(accept, reject));
        if (batch.length === 0) break;
        for (const child of batch) await visit(child, path + '/');
      }
    }
  }
  for (const entry of entries) await visit(entry);
  return files;
}

function measureImageFile(file) {
  return new Promise((resolve) => {
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        src,
        width: img.naturalWidth || 900,
        height: img.naturalHeight || 1200,
      });
    };
    img.onerror = () => {
      resolve({ src, width: 900, height: 1200 });
    };
    img.src = src;
  });
}

/**
 * 解析本地选择的文件夹（webkitdirectory）或拖拽图片列表，构建标准项目结构。
 */
export async function importFilesAsProject(fileList) {
  const files = Array.from(fileList || []);
  let presetsFile = null;
  const imageEntries = [];

  for (const file of files) {
    const rel = file.webkitRelativePath || file.name;
    const parts = rel.split('/').filter(Boolean);
    const fileName = parts[parts.length - 1];
    if (fileName.toLowerCase() === 'presets.json') {
      presetsFile = file;
      continue;
    }
    if (!IMAGE_EXT_RE.test(fileName)) continue;

    // 支持 根目录/01_背景/图.png 或 01_背景/图.png 或直接裸图
    let folderName = '未分组图层';
    let rootTitle = '';
    if (parts.length >= 3) {
      rootTitle = parts[0];
      folderName = parts[parts.length - 2];
    } else if (parts.length === 2) {
      folderName = parts[0];
    }

    imageEntries.push({
      file,
      fileName,
      folderName,
      rootTitle,
    });
  }

  if (imageEntries.length === 0) {
    throw new Error('未在所选内容中发现 PNG / WebP / JPG 图片文件。');
  }

  const groupMap = new Map();
  let detectedTitle = '';
  for (const entry of imageEntries) {
    if (!detectedTitle && entry.rootTitle) detectedTitle = entry.rootTitle;
    if (!groupMap.has(entry.folderName)) {
      groupMap.set(entry.folderName, []);
    }
    groupMap.get(entry.folderName).push(entry);
  }

  const sortedFolderNames = Array.from(groupMap.keys()).sort((a, b) => collator.compare(a, b));
  let canvasWidth = 0;
  let canvasHeight = 0;
  const groups = [];

  for (let gIdx = 0; gIdx < sortedFolderNames.length; gIdx += 1) {
    const rawFolder = sortedFolderNames[gIdx];
    const parsedFolder = parseFolderName(rawFolder, gIdx + 1);
    const groupId = `local_g_${gIdx + 1}`;
    const items = groupMap.get(rawFolder).sort((a, b) => collator.compare(a.fileName, b.fileName));

    const options = [];
    for (let oIdx = 0; oIdx < items.length; oIdx += 1) {
      const item = items[oIdx];
      const measured = await measureImageFile(item.file);
      if (canvasWidth === 0 || canvasHeight === 0) {
        canvasWidth = measured.width;
        canvasHeight = measured.height;
      }
      const parsedOpt = parseFolderName(stripExt(item.fileName), oIdx + 1);
      options.push({
        id: `${groupId}_o_${oIdx + 1}`,
        name: parsedOpt.name,
        src: measured.src,
        mime: item.file.type || 'image/png',
        width: measured.width,
        height: measured.height,
        dx: 0,
        dy: 0,
      });
    }

    groups.push({
      id: groupId,
      name: parsedFolder.name,
      order: parsedFolder.order,
      visible: true,
      locked: false,
      defaultOptionId: options[0]?.id ?? null,
      options,
    });
  }

  groups.sort((a, b) => a.order - b.order);

  // 可选解析 presets.json
  let presets = [];
  if (presetsFile) {
    try {
      const raw = JSON.parse(await presetsFile.text());
      if (Array.isArray(raw)) {
        const groupByName = new Map(groups.map((g) => [g.name, g]));
        presets = raw.map((item, idx) => {
          const selection = {};
          for (const g of groups) selection[g.id] = g.defaultOptionId;
          for (const [k, v] of Object.entries(item.selection || {})) {
            const g = groupByName.get(k);
            if (!g) continue;
            if (v === null || v === '') {
              selection[g.id] = null;
            } else {
              const opt = g.options.find((o) => o.name === v || o.id === v);
              if (opt) selection[g.id] = opt.id;
            }
          }
          return {
            id: `local_p_${idx + 1}`,
            name: item.name || `方案 ${String.fromCharCode(65 + idx)}`,
            note: item.note || '',
            selection,
            hiddenGroups: (Array.isArray(item.hiddenGroups) ? item.hiddenGroups : [])
              .map((name) => groupByName.get(name)?.id)
              .filter(Boolean),
          };
        });
      }
    } catch {
      // presets.json 异常时忽略，不影响主图导入
    }
  }

  return {
    mode: 'workbench',
    title: detectedTitle || STUDIO_CONFIG.defaultTitle,
    canvas: {
      width: canvasWidth || 900,
      height: canvasHeight || 1200,
    },
    groups,
    presets,
  };
}

/**
 * 将一批图片文件转换为可追加到单个分组的 options 数组。
 */
export async function filesToGroupOptions(fileList, groupId, startIndex = 0) {
  const files = Array.from(fileList || [])
    .filter((f) => IMAGE_EXT_RE.test(f.name))
    .sort((a, b) => collator.compare(a.name, b.name));

  const options = [];
  let firstDims = null;
  for (let i = 0; i < files.length; i += 1) {
    const f = files[i];
    const measured = await measureImageFile(f);
    if (!firstDims) firstDims = { width: measured.width, height: measured.height };
    const parsedOpt = parseFolderName(stripExt(f.name), startIndex + i + 1);
    options.push({
      id: `${groupId}_o_${Date.now().toString(36)}_${i}`,
      name: parsedOpt.name,
      src: measured.src,
      mime: f.type || 'image/png',
      width: measured.width,
      height: measured.height,
      dx: 0,
      dy: 0,
    });
  }
  return { options, firstDims };
}
