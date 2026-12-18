(function initI18nSystem(globalScope) {
  "use strict";

  var SiteApp = globalScope.SiteApp || (globalScope.SiteApp = {});
  var SITE_DATA = SiteApp.SITE_DATA;

  if (!SITE_DATA) {
    throw new Error("SiteApp.SITE_DATA must be loaded before i18n.js");
  }

  var currentLang = SITE_DATA.defaultLang || "zh";
  var listeners = [];

  function isSupported(lang) {
    return typeof lang === "string" && SITE_DATA.supportedLangs.indexOf(lang) !== -1;
  }

  function readQueryLang() {
    try {
      if (!globalScope.location || typeof globalScope.location.search !== "string") {
        return null;
      }
      var params = new URLSearchParams(globalScope.location.search);
      var lang = params.get("lang");
      return isSupported(lang) ? lang : null;
    } catch (_err) {
      return null;
    }
  }

  function readStoredLang() {
    try {
      if (!globalScope.localStorage) {
        return null;
      }
      var stored = globalScope.localStorage.getItem(SITE_DATA.storageKey);
      return isSupported(stored) ? stored : null;
    } catch (_err) {
      return null;
    }
  }

  function persistLang(lang) {
    try {
      if (globalScope.localStorage) {
        globalScope.localStorage.setItem(SITE_DATA.storageKey, lang);
      }
    } catch (_err) {
      // 忽略隐私模式或本地受限环境的存储异常
    }
  }

  function syncDocumentMeta(lang) {
    if (typeof document === "undefined") {
      return;
    }
    if (document.documentElement) {
      document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    }
    if (SITE_DATA.meta && SITE_DATA.meta.pageTitle) {
      document.title = pick(SITE_DATA.meta.pageTitle, lang);
    }
    var descEl = document.querySelector('meta[name="description"]');
    if (descEl && SITE_DATA.meta && SITE_DATA.meta.description) {
      descEl.setAttribute("content", pick(SITE_DATA.meta.description, lang));
    }
  }

  function pick(localizedValue, langOverride) {
    if (localizedValue === null || localizedValue === undefined) {
      return "";
    }
    if (typeof localizedValue === "string") {
      return localizedValue;
    }
    var target = isSupported(langOverride) ? langOverride : currentLang;
    if (typeof localizedValue[target] === "string") {
      return localizedValue[target];
    }
    if (typeof localizedValue[SITE_DATA.defaultLang] === "string") {
      return localizedValue[SITE_DATA.defaultLang];
    }
    return "";
  }

  function init() {
    var resolved = readQueryLang() || readStoredLang() || SITE_DATA.defaultLang;
    currentLang = isSupported(resolved) ? resolved : "zh";
    syncDocumentMeta(currentLang);
    return currentLang;
  }

  function getLang() {
    return currentLang;
  }

  function setLang(lang) {
    if (!isSupported(lang)) {
      return currentLang;
    }
    currentLang = lang;
    persistLang(currentLang);
    syncDocumentMeta(currentLang);
    for (var i = 0; i < listeners.length; i += 1) {
      listeners[i](currentLang);
    }
    return currentLang;
  }

  function toggleLang() {
    var nextLang = currentLang === "zh" ? "en" : "zh";
    return setLang(nextLang);
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      return function noop() {};
    }
    listeners.push(listener);
    return function unsubscribe() {
      var idx = listeners.indexOf(listener);
      if (idx !== -1) {
        listeners.splice(idx, 1);
      }
    };
  }

  SiteApp.I18n = {
    init: init,
    getLang: getLang,
    setLang: setLang,
    toggleLang: toggleLang,
    pick: pick,
    subscribe: subscribe
  };
})(typeof window !== "undefined" ? window : globalThis);
