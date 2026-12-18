(function initHomeRenderer(globalScope) {
  "use strict";

  var SiteApp = globalScope.SiteApp || (globalScope.SiteApp = {});
  var SITE_DATA = SiteApp.SITE_DATA;
  var I18n = SiteApp.I18n;

  if (!SITE_DATA || !I18n) {
    throw new Error("site-data.js and i18n.js must be loaded before home-renderer.js");
  }

  var toastTimer = null;
  var isInitialized = false;

  function isSafeUrl(url) {
    if (typeof url !== "string") {
      return false;
    }
    var trimmed = url.trim();
    if (!trimmed) {
      return false;
    }
    return (
      trimmed.indexOf("https://") === 0 ||
      trimmed.indexOf("http://") === 0 ||
      trimmed.indexOf("mailto:") === 0 ||
      trimmed.indexOf("./") === 0
    );
  }

  function isExternalUrl(url) {
    return url.indexOf("https://") === 0 || url.indexOf("http://") === 0;
  }

  function createEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (typeof text === "string") {
      el.textContent = text;
    }
    return el;
  }

  function getUiDict(lang) {
    return SITE_DATA.ui[lang] || SITE_DATA.ui[SITE_DATA.defaultLang];
  }

  function showToast(message) {
    var toastEl = document.getElementById("copy-toast");
    if (!toastEl) {
      return;
    }
    toastEl.textContent = message;
    toastEl.hidden = false;
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function hideToast() {
      toastEl.hidden = true;
    }, 2000);
  }

  function copyToClipboard(text, ui) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(
        function onCopied() {
          showToast(ui.copiedToast);
        },
        function onFailed() {
          showToast(ui.copyFailedToast);
        }
      );
      return;
    }

    try {
      var input = document.createElement("textarea");
      input.value = text;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(input);
      showToast(ok ? ui.copiedToast : ui.copyFailedToast);
    } catch (_err) {
      showToast(ui.copyFailedToast);
    }
  }

  function renderStaticLabels(lang, ui) {
    var textNodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < textNodes.length; i += 1) {
      var key = textNodes[i].getAttribute("data-i18n");
      if (key && typeof ui[key] === "string") {
        textNodes[i].textContent = ui[key];
      }
    }

    var ariaNodes = document.querySelectorAll("[data-i18n-aria]");
    for (var j = 0; j < ariaNodes.length; j += 1) {
      var ariaKey = ariaNodes[j].getAttribute("data-i18n-aria");
      if (ariaKey && typeof ui[ariaKey] === "string") {
        ariaNodes[j].setAttribute("aria-label", ui[ariaKey]);
      }
    }

    var toggleBtn = document.getElementById("lang-toggle");
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-label", ui.langToggleAria);
      var options = toggleBtn.querySelectorAll("[data-lang-option]");
      for (var k = 0; k < options.length; k += 1) {
        var optLang = options[k].getAttribute("data-lang-option");
        options[k].classList.toggle("is-active", optLang === lang);
      }
    }
  }

  function renderProfile(lang) {
    var brandName = document.getElementById("brand-name");
    var heading = document.getElementById("about-heading");
    var eyebrow = document.getElementById("profile-eyebrow");
    var motto = document.getElementById("profile-motto");
    var bioContainer = document.getElementById("profile-bio");
    var tagsContainer = document.getElementById("profile-tags");

    if (brandName) {
      brandName.textContent = SITE_DATA.meta.displayName;
    }
    if (heading) {
      heading.textContent = SITE_DATA.meta.displayName;
    }
    if (eyebrow) {
      eyebrow.textContent = I18n.pick(SITE_DATA.profile.eyebrow, lang);
    }
    if (motto) {
      motto.textContent = I18n.pick(SITE_DATA.profile.motto, lang);
    }

    if (bioContainer) {
      bioContainer.textContent = "";
      var paragraphs = SITE_DATA.profile.bioParagraphs || [];
      for (var i = 0; i < paragraphs.length; i += 1) {
        bioContainer.appendChild(createEl("p", "", I18n.pick(paragraphs[i], lang)));
      }
    }

    if (tagsContainer) {
      tagsContainer.textContent = "";
      var tags = SITE_DATA.profile.tags || [];
      for (var j = 0; j < tags.length; j += 1) {
        tagsContainer.appendChild(createEl("li", "tag-item", I18n.pick(tags[j], lang)));
      }
    }
  }

  function renderLinks(lang, ui) {
    var listEl = document.getElementById("links-list");
    if (!listEl) {
      return;
    }
    listEl.textContent = "";

    var links = SITE_DATA.links || [];
    for (var i = 0; i < links.length; i += 1) {
      var item = links[i];
      var hasValidUrl = isSafeUrl(item.url);
      var isPlaceholder = Boolean(item.placeholder) || !hasValidUrl;

      var li = createEl(
        "li",
        "link-item " + (isPlaceholder ? "is-placeholder" : "is-active")
      );

      var mainNode = hasValidUrl ? createEl("a", "link-main") : createEl("div", "link-main");
      if (hasValidUrl) {
        mainNode.href = item.url.trim();
        if (isExternalUrl(item.url.trim())) {
          mainNode.target = "_blank";
          mainNode.rel = "noopener noreferrer";
        }
      }

      var header = createEl("div", "link-header");
      header.appendChild(createEl("span", "link-label", I18n.pick(item.label, lang)));
      if (isPlaceholder) {
        header.appendChild(createEl("span", "pill pill-placeholder", ui.placeholderBadge));
      }
      mainNode.appendChild(header);

      mainNode.appendChild(createEl("span", "link-value", I18n.pick(item.value, lang)));

      var noteText = I18n.pick(item.note, lang);
      if (noteText) {
        mainNode.appendChild(createEl("span", "link-note", noteText));
      }

      li.appendChild(mainNode);

      var actions = createEl("div", "link-actions");
      if (item.copyText && typeof item.copyText === "string") {
        (function bindCopy(copyValue) {
          var btn = createEl("button", "copy-btn", ui.copyBtn);
          btn.type = "button";
          btn.addEventListener("click", function onCopyClick() {
            copyToClipboard(copyValue, ui);
          });
          actions.appendChild(btn);
        })(item.copyText);
      }

      if (hasValidUrl) {
        var arrow = createEl("span", "link-arrow", "↗");
        arrow.setAttribute("aria-hidden", "true");
        actions.appendChild(arrow);
      }

      if (actions.childNodes.length > 0) {
        li.appendChild(actions);
      }

      listEl.appendChild(li);
    }
  }

  function resolveToolStatusMeta(status, ui) {
    if (status === "live") {
      return { className: "pill pill-live", text: ui.statusLive };
    }
    if (status === "wip") {
      return { className: "pill pill-wip", text: ui.statusWip };
    }
    return { className: "pill pill-placeholder", text: ui.statusPlaceholder };
  }

  function renderTools(lang, ui) {
    var gridEl = document.getElementById("tools-list");
    if (!gridEl) {
      return;
    }
    gridEl.textContent = "";

    var tools = SITE_DATA.tools || [];
    for (var i = 0; i < tools.length; i += 1) {
      var tool = tools[i];
      var hasValidUrl = isSafeUrl(tool.url);
      var isLive = hasValidUrl && tool.status === "live";

      var card = hasValidUrl
        ? createEl("a", "tool-card is-live")
        : createEl("article", "tool-card is-placeholder");

      if (hasValidUrl) {
        card.href = tool.url.trim();
        if (isExternalUrl(tool.url.trim())) {
          card.target = "_blank";
          card.rel = "noopener noreferrer";
        }
      }

      var body = createEl("div");
      var top = createEl("div", "tool-top");
      top.appendChild(createEl("span", "tool-category", I18n.pick(tool.category, lang)));

      var statusMeta = resolveToolStatusMeta(tool.status, ui);
      top.appendChild(createEl("span", statusMeta.className, statusMeta.text));
      body.appendChild(top);

      body.appendChild(createEl("h3", "tool-name", I18n.pick(tool.name, lang)));
      body.appendChild(createEl("p", "tool-desc", I18n.pick(tool.description, lang)));
      card.appendChild(body);

      var foot = createEl("div", "tool-foot");
      var action = createEl(
        "span",
        "tool-action" + (hasValidUrl ? "" : " is-disabled"),
        hasValidUrl ? ui.openTool + " ↗" : ui.toolPending
      );
      foot.appendChild(action);

      if (isLive && hasValidUrl) {
        foot.appendChild(createEl("span", "tool-category", tool.url.trim()));
      }

      card.appendChild(foot);
      gridEl.appendChild(card);
    }
  }

  function renderFooter() {
    var footerCopy = document.getElementById("footer-copy");
    if (footerCopy) {
      var year = new Date().getFullYear();
      footerCopy.textContent =
        "© " + year + " " + SITE_DATA.meta.displayName + " (@" + SITE_DATA.meta.username + ")";
    }
  }

  function render(langOverride) {
    var lang = langOverride || I18n.getLang();
    var ui = getUiDict(lang);
    renderStaticLabels(lang, ui);
    renderProfile(lang);
    renderLinks(lang, ui);
    renderTools(lang, ui);
    renderFooter();
  }

  function init() {
    if (isInitialized) {
      render();
      return;
    }
    isInitialized = true;

    I18n.init();
    I18n.subscribe(function onLangChange(nextLang) {
      render(nextLang);
    });

    var toggleBtn = document.getElementById("lang-toggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", function onToggleClick() {
        I18n.toggleLang();
      });
    }

    render();
  }

  SiteApp.HomeRenderer = {
    init: init,
    render: render,
    isSafeUrl: isSafeUrl
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
