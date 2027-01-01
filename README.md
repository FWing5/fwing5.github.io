# FWing飞 · fwing5.github.io

`https://fwing5.github.io/` 个人静态主页源码。无构建依赖，纯静态 HTML + CSS + 原生 JS。

## 主页版本

- **当前默认首页（`index.html`）**：极简留白版本，仅居中显示头像（`assets/img/avatar.jpg`）、名字 `FWing飞` 与一行小字「这里什么也没有」，无导航与额外入口（样式位于 `assets/css/empty-home.css`）。
- **完整双语版本（`home-full.html`）**：保留原先的自我介绍、联系方式与公开小工具列表页面（支持中英文切换，样式位于 `assets/css/main.css`），日后如需切回只需将其内容替换回 `index.html`。

## 本地预览

直接双击打开 `index.html`（或 `home-full.html`）即可在浏览器查看桌面与移动端效果（无需启动服务器）。

## 如何替换占位文案与新增内容

所有展示内容集中维护在 `assets/js/site-data.js`，按需修改即可：

1. **自我介绍板块**：修改 `profile.motto`、`profile.bioParagraphs`、`profile.tags` 的 `zh` / `en` 文案。
2. **联系方式与个人主页链接**：编辑 `links` 数组，把 `url` 填为真实链接并将 `placeholder` 设为 `false`；如希望支持一键复制（例如邮箱），填入 `copyText` 即可自动出现「复制」按钮。
3. **新增公开小工具**：
   - 将小工具的静态页面放入 `tools/<工具名>/`（如 `tools/color-picker/index.html`）；
   - 在 `assets/js/site-data.js` 的 `tools` 数组中新增条目，将 `status` 设为 `"live"`、`url` 设为 `"./tools/<工具名>/"`。
4. **挂载隐藏子页面（例如搭配预览台）**：
   - 将构建好的静态产物放入 `preview/` 目录；
   - **不要**写入 `site-data.js` 的 `tools` 列表；`robots.txt` 已默认配置 `Disallow: /preview/`。

## 发布到 GitHub Pages

1. 在 GitHub 账号 `fwing5` 下创建公开仓库 `fwing5.github.io`。
2. 在本目录初始化并推送至 `main` 分支：
   ```powershell
   git init
   git branch -M main
   git add .
   git commit -m "init: personal homepage"
   git remote add origin https://github.com/fwing5/fwing5.github.io.git
   git push -u origin main
   ```
3. 打开仓库的 `Settings → Pages`，将 Source 设为 **Deploy from a branch**，选择 `main` 分支 `/ (root)` 并保存，稍等一两分钟即可访问 `https://fwing5.github.io/`。
