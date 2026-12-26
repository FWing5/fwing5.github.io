import { STUDIO_CONFIG } from '../config.js?v=cbac1bf59a18';
import { bytesToBase64Url } from './pack-format.js?v=cbac1bf59a18';
import { buildFeedbackText, encodeSelectionState } from './state.js?v=cbac1bf59a18';
import { encodeAnnotations } from './annotations.js?v=cbac1bf59a18';

const $ = id => document.getElementById(id);
const utf8 = new TextEncoder();
const json = data => utf8.encode(JSON.stringify(data));
const hash = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(text)));
const aes = bytes => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

// Bind each encrypted record to its purpose, project and revision.
async function seal(key, context, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(context) }, key, json(value));
  const output = new Uint8Array(iv.length + data.byteLength);
  output.set(iv);
  output.set(new Uint8Array(data), iv.length);
  return bytesToBase64Url(output);
}

const feedbackKey = async accessKey => aes(await hash('preview-studio/feedback/v1:' + accessKey));
export async function submitFeedback(state, strokes = []) {
  const { packCode: id, version, feedbackToken: token, accessKey } = state;
  const body = await seal(await feedbackKey(accessKey), 'feedback/' + id + '/' + version, {
    summary: buildFeedbackText(state), selection: encodeSelectionState(state, { feedback: true }),
    note: state.clientNote, annotations: encodeAnnotations(strokes),
  });
  if (body.length > 16384) throw new Error(strokes.length
    ? '反馈过长，请精简备注或减少标注后重试。' : '反馈过长，请精简备注后重试。');
  if (!/^[A-Za-z0-9_-]{22}$/.test(id)) throw new Error('分享编号无效。');
  const url = new URL('api/feedback/' + id, STUDIO_CONFIG.apiBaseUrl || location.href);
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' },
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    body: JSON.stringify({ version, token, body }),
  });
  if (!res.ok) {
    const info = await res.json().catch(() => ({}));
    throw new Error(info.error || '提交失败，请重试。');
  }
}

export { aes, hash, json, seal, feedbackKey };

export function initFeedback(store, readAnnotations) {
  const open = $('btnOpenFeedback');
  const submit = $('btnSubmitFeedback');
  const result = $('submissionStatus');
  let lastSubmission;
  store.subscribe(s => {
    const available = s.mode === 'share' && s.version && s.feedbackToken && !s.packBaseOverride;
    if (open) open.hidden = !available;
    submit.classList.toggle('hidden', !available);
    if (lastSubmission && lastSubmission !== s) {
      result.textContent = '';
      lastSubmission = null;
    }
  });
  submit.onclick = async () => {
    const s = store.getState();
    const strokes = readAnnotations?.();
    result.textContent = '正在提交…';
    submit.disabled = true;
    try {
      await submitFeedback(s, strokes);
      lastSubmission = s;
      const current = store.getState() === s && readAnnotations?.() === strokes;
      result.textContent = !current ? '已提交修改前的反馈。' :
        strokes?.length ? '已提交，画师可以查看你的搭配、标注与备注。' : '已提交，画师可以查看你的搭配与备注。';
    } catch (err) {
      result.textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  };
}
