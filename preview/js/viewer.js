import { viewerIcon } from './viewer-icons.js?v=cbac1bf59a18';
import { createViewerThumbnail } from './viewer-thumbnails.js?v=cbac1bf59a18';
import { initAnnotationEditor } from './annotation-editor.js?v=cbac1bf59a18';

const $ = id => document.getElementById(id);

function setIcon(button, icon, label) {
  if (button.dataset.icon === icon) return;
  button.dataset.icon = icon;
  button.replaceChildren(viewerIcon(icon));
  button.title = label;
  button.setAttribute('aria-label', label);
}

function choice(group, option, store) {
  const btn = document.createElement('button');
  btn.className = 'opt-chip';
  btn.dataset.groupId = group.id;
  if (option) {
    btn.dataset.optionId = option.id;
    btn.title = option.name;
    const frame = document.createElement('span');
    frame.className = 'thumb-frame';
    if (option.src) frame.append(createViewerThumbnail(option.src));
    const name = document.createElement('span');
    name.className = 'option-name';
    name.textContent = option.name;
    btn.append(frame, name);
  } else {
    btn.dataset.none = '';
    setIcon(btn, 'none', '无' + group.name);
  }
  const check = viewerIcon('check');
  check.classList.add('choice-check');
  btn.append(check);
  btn.onclick = () => {
    store.selectOption(group.id, option?.id ?? null);
    const state = store.getState();
    if (option && state.hiddenGroups.includes(group.id)) store.toggleGroupVisible(group.id);
    if (state.viewMode !== 'single') store.setViewMode('single');
  };
  return btn;
}

// The visitor can change a selection, but cannot add or replace assets. Keep the
// actual buttons in place so that focus, scroll position and decoded previews survive.
function mountGroup(group, store) {
  const card = $('viewerGroup').content.firstElementChild.cloneNode(true);
  const find = selector => card.querySelector(selector);
  const tool = name => find('[data-action="' + name + '"]');
  const id = group.id;
  const name = find('.group-name');
  name.textContent = name.title = group.name;
  card.setAttribute('aria-label', group.name);
  const current = find('.group-current-label');
  const options = [null, ...group.options].map(opt => choice(group, opt, store));
  find('.options-grid').append(...options);

  const compare = tool('compare'), lock = tool('lock'), eye = tool('visible'), move = tool('move');
  const offsets = find('.offset-row');
  const x = find('[data-axis=x]'), y = find('[data-axis=y]');
  let selected;
  const isComparing = state => state.viewMode === 'compare-group' && state.compareGroupId === id;
  setIcon(compare, 'compare', '单独对比' + group.name);
  compare.onclick = () => store.setViewMode(isComparing(store.getState()) ? 'single' : 'compare-group', id);
  lock.onclick = () => store.toggleGroupLocked(id);
  eye.onclick = () => store.toggleGroupVisible(id);
  setIcon(move, 'move', '微调' + group.name + '的位置');
  function expand(show) {
    offsets.hidden = !show;
    move.classList.toggle('active', show);
    move.setAttribute('aria-expanded', String(show));
  }
  move.onclick = () => {
    expand(offsets.hidden);
    if (!offsets.hidden) offsets.scrollIntoView({ block: 'nearest' });
  };
  x.onchange = y.onchange = () => store.setOptionOffset(id, selected.id, x.value, y.value);
  const reset = tool('reset');
  setIcon(reset, 'reset', '重置偏移');
  reset.onclick = () => store.setOptionOffset(id, selected.id, 0, 0);

  function update(layer, state) {
    const hidden = state.hiddenGroups.includes(id);
    selected = layer.options.find(opt => opt.id === state.selection[id]);
    current.textContent = hidden ? '已隐藏' : selected?.name || '';
    card.classList.toggle('is-hidden-group', hidden);
    card.classList.toggle('is-locked-group', layer.locked);
    setIcon(lock, layer.locked ? 'lock' : 'unlock', layer.locked ? '解除锁定' : '锁定，随机搭配时保留此组');
    setIcon(eye, hidden ? 'eyeOff' : 'eye', hidden ? '显示分组' : '隐藏分组');
    lock.setAttribute('aria-pressed', String(layer.locked));
    eye.setAttribute('aria-pressed', String(!hidden));
    const comparing = isComparing(state);
    compare.classList.toggle('active', comparing);
    compare.setAttribute('aria-pressed', String(comparing));
    compare.title = comparing ? '返回主画布' : '单独对比' + group.name;
    move.disabled = !selected;
    expand(Boolean(selected) && !offsets.hidden);
    x.value = selected?.dx || 0;
    y.value = selected?.dy || 0;
    for (const btn of options) {
      const active = btn.dataset.optionId === selected?.id;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }
  return { card, update };
}

export function initViewer(store) {
  const shuffle = $('btnShuffleUnlocked');
  shuffle.prepend(viewerIcon('shuffle'));
  shuffle.setAttribute('aria-label', shuffle.title);
  shuffle.setAttribute('aria-haspopup', 'dialog');
  shuffle.setAttribute('aria-controls', 'shuffleDialog');
  $('shuffleTitle').prepend(viewerIcon('shuffle'));
  $('cancelShuffle').onclick = () => $('shuffleDialog').close();
  const open = $('btnOpenFeedback'), dialog = $('feedbackDialog'), close = $('btnCloseFeedback');
  const editor = initAnnotationEditor();
  open.prepend(viewerIcon('message'));
  $('btnSubmitFeedback').prepend(viewerIcon('send'));
  setIcon(close, 'close', '关闭反馈');
  open.onclick = () => {
    // Show the actual selection before sending, even when browsing recommendations.
    if (store.getState().viewMode !== 'single') store.setViewMode('single');
    dialog.showModal();
    dialog.scrollTop = 0;
    editor.preview(store.getState());
  };
  close.onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });

  // One encrypted project per page. Opening a different share reloads the page.
  let cards, previous;
  store.subscribe(state => {
    if (!state.groups.length) return;
    if (previous && previous.groups === state.groups && previous.selection === state.selection &&
        previous.hiddenGroups === state.hiddenGroups && previous.viewMode === state.viewMode &&
        previous.compareGroupId === state.compareGroupId) return;
    previous = state;
    if (!cards) {
      cards = state.groups.map(group => mountGroup(group, store));
      $('groupsList').replaceChildren(...cards.map(({ card }) => card).reverse());
    }
    cards.forEach(({ update }, index) => update(state.groups[index], state));
  });
  return editor.read;
}
