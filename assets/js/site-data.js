(function initSiteData(globalScope) {
  "use strict";

  var SiteApp = globalScope.SiteApp || (globalScope.SiteApp = {});

  /**
   * 站点唯一内容配置源（中英文双语）
   * 后续替换自我介绍、补充联系方式或上架公开小工具，只需修改此文件。
   * 注意：隐藏入口工具（如搭配预览台）不要放入下方 tools 列表。
   */
  SiteApp.SITE_DATA = {
    defaultLang: "zh",
    supportedLangs: ["zh", "en"],
    storageKey: "fwing5_site_lang",

    meta: {
      username: "fwing5",
      displayName: "FWing飞",
      siteUrl: "https://fwing5.github.io",
      pageTitle: {
        zh: "FWing飞 | 个人主页",
        en: "FWing飞 | Personal Site"
      },
      description: {
        zh: "FWing飞（@fwing5）的个人主页、联系方式与公开网页小工具集合。",
        en: "Personal homepage, contact links, and public web tools by FWing飞 (@fwing5)."
      }
    },

    ui: {
      zh: {
        skipToContent: "跳到正文",
        navLabel: "主导航",
        navAbout: "自我介绍",
        navLinks: "联系方式",
        navTools: "小工具",
        langToggleAria: "切换为英文",
        tagsLabel: "个人标签",
        linksTitle: "联系方式与个人主页",
        linksDesc: "以下为常用联系渠道与主页入口，标有「待填写」的模板可在 site-data.js 中随时替换。",
        toolsTitle: "公开小工具",
        toolsDesc: "这里收录面向访客开放的纯前端网页小工具，打开即可使用。",
        placeholderBadge: "待填写",
        statusLive: "已上线",
        statusWip: "开发中",
        statusPlaceholder: "占位模板",
        openTool: "打开工具",
        toolPending: "待补充工具路径",
        copyBtn: "复制",
        copiedToast: "已复制到剪贴板",
        copyFailedToast: "复制失败，请手动选择复制",
        footerNote: "托管于 GitHub Pages · 纯静态极简版"
      },
      en: {
        skipToContent: "Skip to content",
        navLabel: "Primary navigation",
        navAbout: "About",
        navLinks: "Links",
        navTools: "Tools",
        langToggleAria: "Switch to Chinese",
        tagsLabel: "Profile tags",
        linksTitle: "Contact & Links",
        linksDesc: "Public profiles and contact channels. Placeholder items can be updated anytime in site-data.js.",
        toolsTitle: "Public Tools",
        toolsDesc: "Lightweight client-side web tools that run directly in your browser.",
        placeholderBadge: "TBD",
        statusLive: "Live",
        statusWip: "In Progress",
        statusPlaceholder: "Template",
        openTool: "Open Tool",
        toolPending: "URL to be added",
        copyBtn: "Copy",
        copiedToast: "Copied to clipboard",
        copyFailedToast: "Copy failed. Please copy manually.",
        footerNote: "Hosted on GitHub Pages · Minimal Static Edition"
      }
    },

    profile: {
      eyebrow: {
        zh: "@fwing5 · fwing5.github.io",
        en: "@fwing5 · fwing5.github.io"
      },
      motto: {
        zh: "这里是座右铭 / 一句话个人标语",
        en: "Your motto or one-line personal tagline goes here"
      },
      bioParagraphs: [
        {
          zh: "这里是自我介绍（第一段）：可以简要写明你的身份、创作方向或常用领域。",
          en: "Bio paragraph 1 placeholder: briefly introduce who you are and what you create."
        },
        {
          zh: "这里是自我介绍（第二段）：可以补充你近期的创作重点、兴趣方向，或这个网站用来分享什么内容。",
          en: "Bio paragraph 2 placeholder: share your current focus, interests, or what visitors can find here."
        }
      ],
      tags: [
        { zh: "这里是身份标签", en: "Role Placeholder" },
        { zh: "这里是创作方向", en: "Focus Placeholder" },
        { zh: "这里是关键词", en: "Keyword Placeholder" }
      ]
    },

    links: [
      {
        id: "github",
        label: { zh: "GitHub", en: "GitHub" },
        value: { zh: "github.com/fwing5", en: "github.com/fwing5" },
        note: { zh: "代码仓库与公开小工具源码", en: "Repositories and public tool sources" },
        url: "https://github.com/fwing5",
        copyText: "",
        placeholder: false
      },
      {
        id: "email",
        label: { zh: "邮箱 / Email", en: "Email" },
        value: { zh: "这里是公开联系邮箱", en: "Your public email address goes here" },
        note: { zh: "填入 mailto: 链接与 copyText 后可点击发送或一键复制", en: "Set mailto: url and copyText to enable click & copy" },
        url: "",
        copyText: "",
        placeholder: true
      },
      {
        id: "portfolio",
        label: { zh: "这里是作品主页平台", en: "Portfolio Platform Placeholder" },
        value: { zh: "这里是平台账号 / 主页地址", en: "Account handle or profile URL goes here" },
        note: { zh: "例如 Pixiv、ArtStation、站酷或 Lofter", en: "e.g., Pixiv, ArtStation, or Behance" },
        url: "",
        copyText: "",
        placeholder: true
      },
      {
        id: "social",
        label: { zh: "这里是社交平台 / 约稿入口", en: "Social / Commission Placeholder" },
        value: { zh: "这里是社交账号或约稿页面链接", en: "Social handle or commission info link" },
        note: { zh: "例如 微博、小红书、B站、X 或米画师", en: "e.g., X, Xiaohongshu, Bilibili, or commission sheet" },
        url: "",
        copyText: "",
        placeholder: true
      }
    ],

    tools: [
      {
        id: "tool-template-1",
        name: {
          zh: "这里是小工具名称 01",
          en: "Public Tool Name 01"
        },
        description: {
          zh: "这里是小工具简介：简短说明它的用途、输入和输出，方便访客一眼看懂。",
          en: "Tool description placeholder: briefly explain what this browser tool does."
        },
        category: {
          zh: "这里是工具分类",
          en: "Category Placeholder"
        },
        status: "placeholder",
        url: ""
      },
      {
        id: "tool-template-2",
        name: {
          zh: "这里是小工具名称 02",
          en: "Public Tool Name 02"
        },
        description: {
          zh: "这里是小工具简介：将静态页面放到 tools/<工具名>/ 并把 url 设为 ./tools/<工具名>/ 即可上线。",
          en: "Place a static subpage under tools/<name>/ and point url to ./tools/<name>/ to publish."
        },
        category: {
          zh: "创作 / 效率",
          en: "Creative / Utility"
        },
        status: "placeholder",
        url: ""
      }
    ]
  };
})(typeof window !== "undefined" ? window : globalThis);
