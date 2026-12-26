import { GRID, INKS, MAX_POINTS, MAX_STROKES, drawAnnotations } from './annotations.js?v=cbac1bf59a18';
import { renderCompositeToCanvas } from './renderer.js?v=cbac1bf59a18';
import { encodeSelectionState } from './state.js?v=cbac1bf59a18';
import { viewerIcon } from './viewer-icons.js?v=cbac1bf59a18';

const $ = id => document.getElementById(id);

// Simplify completed strokes within roughly one screen pixel. Iterative
// Douglas-Peucker keeps corners, and a long straight line costs just two points.
function simplify(points) {
  if (points.length <= 2) return points;
  const last = points.length - 1;
  const keep = new Set([0, last]);
  const ranges = [[0, last]];
  while (ranges.length) {
    const [a, b] = ranges.pop();
    const [x, y] = points[a];
    const dx = points[b][0] - x, dy = points[b][1] - y;
    const length2 = dx * dx + dy * dy;
    let max = 4 ** 2, farthest = a;
    for (let i = a + 1; i < b; i++) {
      const u = points[i][0] - x, v = points[i][1] - y;
      const t = length2 ? Math.max(0, Math.min(1, (u * dx + v * dy) / length2)) : 0;
      const distance = (u - t * dx) ** 2 + (v - t * dy) ** 2;
      if (distance > max) { max = distance; farthest = i; }
    }
    if (farthest !== a) {
      keep.add(farthest);
      ranges.push([a, farthest], [farthest, b]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

function brushPicker(container, labels, initial, setup) {
  let selected = initial;
  labels.forEach((name, i) => {
    const btn = document.createElement('button');
    btn.title = name;
    btn.setAttribute('aria-label', name);
    btn.setAttribute('aria-pressed', String(i === selected));
    setup(btn, i);
    btn.onclick = () => {
      container.children[selected].setAttribute('aria-pressed', 'false');
      selected = i;
      btn.setAttribute('aria-pressed', 'true');
    };
    container.append(btn);
  });
  return () => selected;
}

export function initAnnotationEditor() {
  const preview = $('feedbackPreview'), edit = $('btnAnnotate');
  const dialog = $('annotationDialog'), base = $('annotationBase'), canvas = $('annotationCanvas');
  const undo = $('annotationUndo'), redo = $('annotationRedo'), clear = $('annotationClear');
  const status = $('annotationStatus');
  const ink = brushPicker($('annotationColors'), ['红色', '橙色', '绿色', '蓝色', '紫色', '白色', '黑色'], 0, (btn, i) => {
    btn.dataset.ink = i;
    btn.style.setProperty('--ink-color', INKS[i]);
    btn.append(viewerIcon('check'));
  });
  const pen = brushPicker($('annotationPens'), ['细笔', '中笔', '粗笔'], 1, (btn, i) => {
    btn.style.setProperty('--pen-size', [5, 9, 14][i] + 'px');
  });

  // One page holds one project. Keep edits with their exact combination, even
  // if the visitor temporarily switches to another outfit or types a note.
  const drafts = new Map();
  let key, saved, history, index, active, renderId = 0;
  function refreshPreview() {
    const ctx = preview.getContext('2d');
    ctx.drawImage(base, 0, 0);
    drawAnnotations(preview, saved);
    edit.querySelector('span').textContent = saved.length ? '编辑标注' : '在图上标注';
    $('btnSubmitFeedback').querySelector('span').textContent =
      saved.length ? '提交搭配、标注与备注' : '提交搭配与备注给画师';
  }
  async function prepare(state) {
    const id = ++renderId;
    key = encodeSelectionState({ ...state, canvasBg: undefined }, { feedback: true });
    saved = drafts.get(key) || [];
    edit.disabled = true;
    preview.width = state.canvas.width;
    preview.height = state.canvas.height;
    try {
      await renderCompositeToCanvas(base, state, state.selection, state.hiddenGroups, { background: state.canvasBg });
      if (id !== renderId) return;
      refreshPreview();
      edit.disabled = false;
    } catch {
      if (id === renderId) $('submissionStatus').textContent = '画面加载失败，请关闭反馈后重新打开。';
    }
  }
  function repaint() {
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    drawAnnotations(canvas, history[index]);
    undo.disabled = index === 0;
    redo.disabled = index === history.length - 1;
    clear.disabled = !history[index].length;
    status.textContent = '';
  }
  function change(strokes) {
    index++;
    history.length = index;
    history.push(strokes);
    repaint();
  }
  edit.onclick = () => {
    canvas.width = base.width;
    canvas.height = base.height;
    base.parentElement.style.setProperty('--art-ratio', base.width / base.height);
    history = [[], ...saved.map((_, i) => saved.slice(0, i + 1))];
    index = saved.length;
    active = null;
    repaint();
    dialog.showModal();
  };
  undo.onclick = () => { if (!active && index > 0) { index--; repaint(); } };
  redo.onclick = () => { if (!active && index + 1 < history.length) { index++; repaint(); } };
  clear.onclick = () => { if (!active) change([]); };
  dialog.onkeydown = e => {
    if (!(e.metaKey || e.ctrlKey) || !['z', 'y'].includes(e.key.toLowerCase())) return;
    e.preventDefault();
    if (e.shiftKey || e.key.toLowerCase() === 'y') redo.click();
    else undo.click();
  };
  $('annotationCancel').onclick = () => dialog.close();
  $('annotationDone').onclick = () => {
    if (active) return;
    saved = history[index];
    if (saved.length) drafts.set(key, saved);
    else drafts.delete(key);
    refreshPreview();
    $('submissionStatus').textContent = '';
    dialog.close();
  };

  function point(event) {
    const rect = canvas.getBoundingClientRect();
    const coord = n => Math.round(GRID * Math.max(0, Math.min(1, n)));
    return [coord((event.clientX - rect.left) / rect.width), coord((event.clientY - rect.top) / rect.height)];
  }
  const full = '标注已达上限，请撤销部分笔画后再画。';
  canvas.onpointerdown = e => {
    if (active || !e.isPrimary || e.button !== 0) return;
    if (history[index].length >= MAX_STROKES) { status.textContent = full; return; }
    status.textContent = '';
    canvas.setPointerCapture(e.pointerId);
    active = { id: e.pointerId, ink: ink(), pen: pen(), points: [point(e)] };
    drawAnnotations(canvas, [active]);
  };
  function extend(e) {
    if (e.pointerId !== active?.id) return;
    const prev = active.points.at(-1), next = point(e);
    if (prev[0] === next[0] && prev[1] === next[1]) return;
    active.points.push(next);
    drawAnnotations(canvas, [{ ...active, points: [prev, next] }]);
    if (active.points.length >= 4096) finish();
  }
  function finish() {
    const { ink, pen, points } = active;
    active = null;
    const stroke = { ink, pen, points: simplify(points) };
    const strokes = [...history[index], stroke];
    if (strokes.reduce((n, s) => n + s.points.length, 0) > MAX_POINTS) {
      repaint();
      status.textContent = full;
    } else change(strokes);
  }
  canvas.onpointermove = extend;
  canvas.onpointerup = e => {
    extend(e);
    if (active?.id === e.pointerId) finish();
  };
  canvas.onlostpointercapture = canvas.onpointercancel = e => {
    if (active?.id !== e.pointerId) return;
    active = null;
    repaint();
  };
  return { preview: prepare, read: () => saved };
}
