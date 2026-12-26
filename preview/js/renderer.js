const imageCache = new Map();
const canvasDraws = new WeakMap();

export function releaseImage(src) {
  imageCache.delete(src);
  if (src?.startsWith('blob:')) URL.revokeObjectURL(src);
}

/**
 * 按自底向上顺序解析待绘制图层列表。
 */
export function resolveActiveLayers(project, selection, hiddenGroups = []) {
  const hiddenSet = new Set(hiddenGroups);
  const sortedGroups = [...(project.groups || [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  );
  const layers = [];
  for (const group of sortedGroups) {
    if (hiddenSet.has(group.id)) continue;
    const selectedId = selection?.[group.id];
    if (!selectedId) continue;
    const option = group.options.find((o) => o.id === selectedId);
    if (!option || !option.src) continue;
    layers.push({ group, option });
  }
  return layers;
}

/**
 * 带缓存的图像加载器，重复切换同一图层时零解码延迟。
 */
export function loadImageElement(src) {
  if (!src) return Promise.resolve(null);
  if (imageCache.has(src)) {
    return imageCache.get(src);
  }
  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(src);
      reject(new Error(`图片加载失败: ${src}`));
    };
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

function fillCanvasBackground(ctx, width, height, background) {
  if (background === 'transparent') return;
  if (background === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    return;
  }
  if (background === 'light') {
    ctx.fillStyle = '#ebe8e2';
    ctx.fillRect(0, 0, width, height);
    return;
  }
  if (background === 'dark') {
    ctx.fillStyle = '#1f232b';
    ctx.fillRect(0, 0, width, height);
    return;
  }
  // checker 透明棋盘格（仅画布预览时使用）
  const tile = Math.max(12, Math.round(Math.min(width, height) / 48));
  ctx.fillStyle = '#f5f4f0';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#e4e2dc';
  for (let y = 0; y < height; y += tile) {
    for (let x = 0; x < width; x += tile) {
      if (((x / tile) + (y / tile)) % 2 === 0) {
        ctx.fillRect(x, y, tile, tile);
      }
    }
  }
}

/**
 * 将指定搭配按画布基准比例与偏移合成绘制到目标 Canvas。
 */
export async function renderCompositeToCanvas(
  canvas,
  project,
  selection,
  hiddenGroups = [],
  options = {},
) {
  const baseWidth = project.canvas?.width || 900;
  const baseHeight = project.canvas?.height || 1200;
  const scale = options.scale ?? 1;
  const targetWidth = Math.max(1, Math.round(baseWidth * scale));
  const targetHeight = Math.max(1, Math.round(baseHeight * scale));

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, targetWidth, targetHeight);
  fillCanvasBackground(ctx, targetWidth, targetHeight, options.background || 'transparent');

  const draw = Symbol();
  canvasDraws.set(canvas, draw);
  const layers = resolveActiveLayers(project, selection, hiddenGroups);
  const loaded = await Promise.all(
    layers.map(async (layer) => ({
      layer,
      img: await loadImageElement(layer.option.src),
    })),
  );

  if (canvasDraws.get(canvas) !== draw) return;
  for (const { layer, img } of loaded) {
    if (!img) continue;
    const natW = img.naturalWidth || baseWidth;
    const natH = img.naturalHeight || baseHeight;

    // 若图层尺寸与主画布一致则 1:1 映射；否则按 fit-inside 居中贴合主画布
    const fitRatio = Math.min(baseWidth / natW, baseHeight / natH);
    const drawW = natW * fitRatio * scale;
    const drawH = natH * fitRatio * scale;
    const baseX = (targetWidth - drawW) / 2;
    const baseY = (targetHeight - drawH) / 2;
    const offsetX = (layer.option.dx || 0) * scale;
    const offsetY = (layer.option.dy || 0) * scale;

    ctx.drawImage(img, baseX + offsetX, baseY + offsetY, drawW, drawH);
  }
}

/**
 * 在离屏全尺寸 Canvas 上合成高清预览图并导出 PNG Blob。
 */
export async function exportCompositePng(project, selection, hiddenGroups = [], options = {}) {
  const offscreen = document.createElement('canvas');
  const exportBg = options.background === 'checker' ? 'transparent' : (options.background || 'transparent');
  await renderCompositeToCanvas(offscreen, project, selection, hiddenGroups, {
    background: exportBg,
    scale: 1,
  });

  return new Promise((resolve, reject) => {
    offscreen.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG 导出失败'));
      },
      'image/png',
    );
  });
}

/**
 * 计算多个对比方案之间存在差异的分组 ID 集合。
 */
export function findSelectionDifferences(presets, groups) {
  const diffGroupIds = new Set();
  if (!presets || presets.length < 2) return diffGroupIds;

  for (const group of groups) {
    const values = new Set();
    for (const preset of presets) {
      const hidden = (preset.hiddenGroups || []).includes(group.id);
      const val = hidden ? '__HIDDEN__' : (preset.selection?.[group.id] ?? '__NONE__');
      values.add(val);
    }
    if (values.size > 1) {
      diffGroupIds.add(group.id);
    }
  }
  return diffGroupIds;
}
