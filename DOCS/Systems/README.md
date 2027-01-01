# 系统索引

本目录记录 `fwing5.github.io` 个人静态站点的系统划分、依赖关系与公开接口。所有系统均为无构建、纯前端静态实现，可通过 `file://` 直接打开或部署至 GitHub Pages。

## 系统总览

| 系统名称 | 系统作用简述 | 相关系统（依赖） | 涉及脚本相对路径 | 详细系统文档相对路径 |
| :--- | :--- | :--- | :--- | :--- |
| 站点内容配置系统 | 集中维护站点的中英文双语内容、占位模板、联系方式及公开小工具清单 | 无 | `assets/js/site-data.js` | `DOCS/Systems/site-config.md` |
| 双语切换系统 | 管理当前语言状态、持久化用户偏好、同步文档语言属性并通知订阅者重渲染 | 站点内容配置系统 | `assets/js/i18n.js` | `DOCS/Systems/i18n-system.md` |
| 首页渲染与交互系统 | 读取配置与当前语言，安全渲染自我介绍、联系方式及公开小工具三大板块并绑定交互 | 站点内容配置系统、双语切换系统 | `assets/js/home-renderer.js` | `DOCS/Systems/home-render.md` |

## 页面版本说明

- `index.html`：当前对外生效的极简留白首页，纯 HTML + CSS（`assets/css/empty-home.css`）+ 头像（`assets/img/avatar.jpg`），不加载任何脚本，仅居中展示头像、名字与「这里什么也没有」。
- `home-full.html`：保留的完整双语模块化主页版本（包含自我介绍、联系方式与公开小工具列表），复用下方三个脚本系统与 `assets/css/main.css`。

## 加载顺序约束

为保证不依赖本地服务器（兼容 `file://` 双击预览与 GitHub Pages 静态托管），`home-full.html` 按依赖顺序以普通脚本加载，并统一挂载于 `window.SiteApp` 命名空间：

1. `assets/js/site-data.js`
2. `assets/js/i18n.js`
3. `assets/js/home-renderer.js`
