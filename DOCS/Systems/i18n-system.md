# 双语切换系统

## 系统作用简述

双语切换系统负责管理站点的当前显示语言（中文 `zh` / 英文 `en`），启动时按 URL 参数、本地存储偏好与默认配置依次确定初始语言，并在切换语言时同步更新 `<html lang>`、`document.title`、持久化存储以及通知所有已注册的订阅者重新渲染视图。

## 相关系统

- 站点内容配置系统（`assets/js/site-data.js`）

## 涉及脚本相对路径

- `assets/js/i18n.js`

## 当前已知问题

- 在隐私模式或部分本地 `file://` 环境下 `localStorage` 可能被浏览器禁用，已做安全降级（仅在当前会话内存中生效）。

## 公开接口

挂载在 `window.SiteApp.I18n`：

- `I18n.init(): string`
  - 初始化语言状态：优先读取 URL 查询参数 `?lang=zh|en`，其次读取 `localStorage[SITE_DATA.storageKey]`，否则回退为 `SITE_DATA.defaultLang`。
  - 同步更新 `document.documentElement.lang` 与 `document.title`，返回最终激活的语言代码。
- `I18n.getLang(): string`
  - 返回当前激活语言代码（`"zh"` 或 `"en"`）。
- `I18n.setLang(lang: string): string`
  - 若 `lang` 属于 `SITE_DATA.supportedLangs` 且与当前语言不同（或强制同步），更新当前语言、写入 `localStorage`、同步文档属性，并依次调用所有订阅回调。
  - 传入非法语言代码时忽略并返回当前语言。
- `I18n.toggleLang(): string`
  - 在 `"zh"` 与 `"en"` 之间切换，并返回切换后的语言代码。
- `I18n.pick(localizedValue, fallbackLang?): string`
  - 从 `{ zh, en }` 双语对象中取出当前语言对应文本；若缺省则回退至 `fallbackLang` 或 `defaultLang`；若直接传入字符串则原样返回。
- `I18n.subscribe(listener: (lang: string) => void): () => void`
  - 注册语言变化监听器，返回取消订阅函数。

## 使用规范与限制

- 必须在 `assets/js/site-data.js` 之后加载。
- 视图模块不应自行读写 `localStorage` 语言键或直接修改 `<html lang>`，均应通过 `I18n` 接口操作。
