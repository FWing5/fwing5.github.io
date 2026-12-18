# 站点内容配置系统

## 系统作用简述

站点内容配置系统是整个个人主页唯一的静态内容数据源，负责声明站点元数据、支持语言列表、界面固定文案、自我介绍占位内容、联系方式与主页链接，以及公开小工具列表。日后修改文案、补充社交链接或上架新的公开小工具时，只需编辑本系统脚本，无需改动渲染或样式代码。

## 相关系统

无（底层数据系统，不依赖其他系统）。

## 涉及脚本相对路径

- `assets/js/site-data.js`

## 当前已知问题

- 当前自我介绍、部分联系方式与小工具条目均为占位模板，待站长填入正式内容。
- 暂未接入自动化构建校验，人工修改对象字段时需保持 `zh` / `en` 双语键结构完整。

## 公开接口

挂接在 `window.SiteApp.SITE_DATA`（只读配置对象）：

- `SITE_DATA.defaultLang`: `string`，默认语言代码（`"zh"`）。
- `SITE_DATA.supportedLangs`: `string[]`，支持的语言代码数组（`["zh", "en"]`）。
- `SITE_DATA.storageKey`: `string`，本地持久化语言偏好的 `localStorage` 键名。
- `SITE_DATA.meta`: 站点级元数据：
  - `username`: `string`（`"fwing5"`）
  - `displayName`: `string`（`"FWing飞"`）
  - `siteUrl`: `string`（`"https://fwing5.github.io"`）
  - `pageTitle`: `{ zh: string, en: string }`
  - `description`: `{ zh: string, en: string }`
- `SITE_DATA.ui`: 导航、板块标题、按钮、状态文案与页脚的双语字典（`{ zh: {...}, en: {...} }`）。
- `SITE_DATA.profile`: 自我介绍板块数据：
  - `eyebrow`: `{ zh: string, en: string }`
  - `motto`: `{ zh: string, en: string }`
  - `bioParagraphs`: `Array<{ zh: string, en: string }>`
  - `tags`: `Array<{ zh: string, en: string }>`
- `SITE_DATA.links`: 联系方式与个人主页链接数组，每项包含：
  - `id`: `string`
  - `label`: `{ zh: string, en: string }`
  - `value`: `{ zh: string, en: string }`（展示文本，如 `@fwing5` 或占位说明）
  - `note`: `{ zh: string, en: string }`（简短补充说明）
  - `url`: `string`（有效链接，如 `https://...` 或 `mailto:...`；为空字符串时渲染为待填写占位项）
  - `copyText`: `string`（可选，若提供则支持一键复制按钮，适用于邮箱或账号 ID）
  - `placeholder`: `boolean`（是否属于占位项，用于显示轻微占位样式）
- `SITE_DATA.tools`: 公开小工具列表数组，每项包含：
  - `id`: `string`
  - `name`: `{ zh: string, en: string }`
  - `description`: `{ zh: string, en: string }`
  - `category`: `{ zh: string, en: string }`
  - `status`: `"live" | "placeholder" | "wip"`
  - `url`: `string`（相对路径如 `./tools/color-picker/` 或完整外部 URL；为空字符串时不可点击）

## 使用规范与限制

- 隐藏工具（如搭配预览台）**不得**加入 `SITE_DATA.tools`，以保持隐藏入口约定。
- 所有 `url` 字段仅允许 `http://`、`https://`、`mailto:` 或相对路径 `./` 开头。
