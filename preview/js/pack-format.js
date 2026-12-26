const ENC_MAGIC = [0x50, 0x45, 0x4e, 0x43]; // "PENC"
const PLAIN_MAGIC = [0x50, 0x53, 0x50, 0x4b]; // "PSPK"
const SUPPORTED_VERSION = 1;
const KEY_MODE_RAW = 1;
const KEY_MODE_PBKDF2 = 2;
const PBKDF2_ITERATIONS = 100_000;

function makePackError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function matchesMagic(bytes, magic) {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i += 1) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

export function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(str) {
  const normalized = str.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  let binary;
  try {
    binary = atob(normalized + padding);
  } catch {
    throw makePackError('WRONG_KEY', '访问码格式无效，请检查是否完整复制。');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * 解析 PSPK 明文包，返回 manifest 与每张图层对应的 Blob 数组（按 option 索引或直接挂载）。
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ manifest: object, assetBlobs: Map<string, Blob> }}
 */
export function parsePlainBundle(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < 9 || !matchesMagic(bytes, PLAIN_MAGIC)) {
    throw makePackError('INVALID_FORMAT', '数据包内容损坏或版本不兼容。');
  }
  const version = bytes[4];
  if (version !== SUPPORTED_VERSION) {
    throw makePackError('INVALID_FORMAT', `不支持的数据包版本: v${version}`);
  }

  const view = new DataView(arrayBuffer, bytes.byteOffset, bytes.byteLength);
  const manifestLen = view.getUint32(5, false);
  const blobStart = 9 + manifestLen;
  if (blobStart > bytes.length) {
    throw makePackError('INVALID_FORMAT', '数据包清单长度超出文件范围。');
  }

  const decoder = new TextDecoder('utf-8');
  let manifest;
  try {
    manifest = JSON.parse(decoder.decode(bytes.subarray(9, blobStart)));
  } catch {
    throw makePackError('INVALID_FORMAT', '数据包清单 JSON 解析失败。');
  }

  const assetBlobs = new Map();
  for (const group of manifest.groups || []) {
    for (const option of group.options || []) {
      const start = blobStart + option.offset;
      const end = start + option.length;
      if (start < blobStart || end > bytes.length) {
        throw makePackError('INVALID_FORMAT', `素材「${option.name}」数据区间越界。`);
      }
      const slice = bytes.subarray(start, end);
      assetBlobs.set(option.id, new Blob([slice], { type: option.mime || 'image/webp' }));
    }
  }

  return { manifest, assetBlobs };
}

/**
 * 使用浏览器 Web Crypto API 解密 PENC 加密素材包。
 * @param {ArrayBuffer} arrayBuffer
 * @param {string} accessKey
 * @returns {Promise<{ manifest: object, assetBlobs: Map<string, Blob> }>}
 */
export async function decryptPackBuffer(arrayBuffer, accessKey) {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw makePackError(
      'NO_WEB_CRYPTO',
      '当前页面不在安全上下文（HTTPS 或 localhost），浏览器无法启用 Web Crypto 解密。',
    );
  }
  const cleanKey = (accessKey || '').trim();
  if (!cleanKey) {
    throw makePackError('WRONG_KEY', '请输入访问码。');
  }

  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < 34 || !matchesMagic(bytes, ENC_MAGIC)) {
    throw makePackError('INVALID_FORMAT', '该文件不是有效的加密素材包。');
  }
  const version = bytes[4];
  if (version !== SUPPORTED_VERSION) {
    throw makePackError('INVALID_FORMAT', `不支持的加密包版本: v${version}`);
  }

  const keyMode = bytes[5];
  const iv = bytes.subarray(6, 18);
  let cryptoKey;
  let ciphertextWithTag;

  if (keyMode === KEY_MODE_RAW) {
    const rawKeyBytes = base64UrlToBytes(cleanKey);
    if (rawKeyBytes.length !== 16 && rawKeyBytes.length !== 32) {
      throw makePackError('WRONG_KEY', '访问码不正确，请检查是否遗漏了字符。');
    }
    cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      rawKeyBytes,
      { name: 'AES-GCM' },
      false,
      ['decrypt'],
    );
    ciphertextWithTag = bytes.subarray(18);
  } else if (keyMode === KEY_MODE_PBKDF2) {
    if (bytes.length < 50) {
      throw makePackError('INVALID_FORMAT', '加密包数据不完整。');
    }
    const salt = bytes.subarray(18, 34);
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(cleanKey),
      { name: 'PBKDF2' },
      false,
      ['deriveKey'],
    );
    cryptoKey = await globalThis.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );
    ciphertextWithTag = bytes.subarray(34);
  } else {
    throw makePackError('INVALID_FORMAT', `未知密钥模式: ${keyMode}`);
  }

  let plainBuffer;
  try {
    plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      ciphertextWithTag,
    );
  } catch {
    throw makePackError('WRONG_KEY', '访问码错误或素材包已损坏，无法解密。');
  }

  return parsePlainBundle(plainBuffer);
}
