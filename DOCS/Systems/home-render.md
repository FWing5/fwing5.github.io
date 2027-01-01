# 首页渲染与交互系统

## 系统作用简述

首页渲染与交互系统负责将站点内容配置按当前语言渲染到完整版主页 `home-full.html` 的对应容器中，覆盖顶部导航与双语切换按钮、自我介绍板块、联系方式与个人主页链接板块、公开小工具列表区以及页脚，并处理复制联系方式等轻量交互反馈。（当前站点根入口 `index.html` 为不加载脚本的极简留白首页。）

## 相关系统

- 站点内容配置系统（`assets/js/site-data.js`）
- 双语切换系统（`assets/js/i18n.js`）

## 涉及脚本相对路径

- `assets/js/home-renderer.js`

## 当前已知问题

- 暂无分页或搜索过滤；当公开小工具数量超过 12 个时，可按需在本系统扩展按 `category` 筛选能力。

## 公开接口

挂载在 `window.SiteApp.HomeRenderer`：

- `HomeRenderer.init(): void`
  - 初始化 `I18n`，绑定语言切换按钮事件，订阅语言变化回调，并执行首次全量渲染。
  - 在浏览器环境中于 `DOMContentLoaded` 时自动调用一次；在测试或外部脚本中也可手动调用。
- `HomeRenderer.render(lang?: string): void`
  - 根据传入或当前激活语言，重新渲染以下区域：
    - 静态带 `data-i18n` 属性的文案与 `aria-label`
    - 自我介绍板块（公开名、账号标识、座右铭、简介段落、标签列表）
    - 联系方式与个人主页链接列表（含外链安全属性 `rel="noopener noreferrer"`、占位状态展示与一键复制按钮）
    - 公开小工具卡片网格（支持上线可点击卡片与占位/规划中卡片）
    - 页脚年份与版权信息
- `HomeRenderer.isSafeUrl(url: string): boolean`
  - 校验链接协议白名单（仅允许 `http://`、`https://`、`mailto:` 与 `./` 相对路径），防止非法协议注入。

## 使用规范与限制

- 必须使用安全 DOM API（`document.createElement`、`textContent` 等）构建节点，禁止将配置数据拼接进 `innerHTML`。
- 必须在 `assets/js/site-data.js` 与 `assets/js/i18n.js` 之后加载。
