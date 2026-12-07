(function () {
  const menuDestinations = new Set([
    "/stock.html",
    "/flavors.html",
    "/yogurt.html",
    "/gelato.html",
  ]);

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (!link) return;

    const eventName = link.dataset.analyticsEvent || eventNameFor(link);
    if (!eventName || typeof window.gtag !== "function") return;

    const destination = new URL(link.href, window.location.href);
    window.gtag("event", eventName, {
      link_text: link.textContent.trim().replace(/\s+/g, " ").slice(0, 80),
      link_url: `${destination.origin}${destination.pathname}${destination.hash}`,
      page_path: window.location.pathname,
      transport_type: "beacon",
    });
  });

  function eventNameFor(link) {
    const destination = new URL(link.href, window.location.href);

    if (destination.protocol === "tel:") return "phone_click";
    if (
      destination.hostname === "share.google" ||
      destination.hostname === "maps.google.com" ||
      (destination.hostname === "www.google.com" && destination.pathname.startsWith("/maps"))
    ) {
      return "directions_click";
    }

    if (
      destination.origin === window.location.origin &&
      (menuDestinations.has(destination.pathname) || /^#(?:flavors|nutrition|stock-list|yogurt-flavors|gelato-flavors)$/.test(destination.hash))
    ) {
      return "menu_view";
    }

    return "";
  }
})();

(function loadSweetEscapeChat() {
  if (document.querySelector('script[data-sweet-chat]')) return;

  const source = document.currentScript?.src || window.location.href;
  const root = new URL(".", source);
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("chat.css?v=20260923-1", root).href;
  stylesheet.dataset.sweetChat = "";

  const script = document.createElement("script");
  script.src = new URL("chat.js?v=20261202-dietary-safe", root).href;
  script.defer = true;
  script.dataset.sweetChat = "";

  document.head.append(stylesheet, script);
})();

(function loadAdvertisingPixels() {
  if (
    !["www.sweetescapememphis.com", "sweetescapememphis.com"].includes(window.location.hostname) ||
    navigator.globalPrivacyControl === true ||
    window.location.pathname === "/rewards.html"
  ) return;

  if (window.ttq) return;

  const pixelId = "DCBG2F3C77U7DBQVK5CG";
  const sdkUrl = "https://analytics.tiktok.com/i18n/pixel/events.js";
  window.TiktokAnalyticsObject = "ttq";
  const queue = window.ttq = [];
  queue.methods = [
    "page", "track", "identify", "instances", "debug", "on", "off", "once",
    "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent",
    "revokeConsent", "grantConsent",
  ];
  queue.setAndDefer = (target, method) => {
    target[method] = (...args) => target.push([method, ...args]);
  };
  for (const method of queue.methods) queue.setAndDefer(queue, method);
  queue.instance = (id) => {
    const instance = queue._i[id] || [];
    for (const method of queue.methods) queue.setAndDefer(instance, method);
    return instance;
  };
  queue._i = { [pixelId]: [] };
  queue._i[pixelId]._u = sdkUrl;
  queue._t = { [pixelId]: Date.now() };
  queue._o = { [pixelId]: {} };

  const script = document.createElement("script");
  script.async = true;
  script.src = `${sdkUrl}?sdkid=${pixelId}&lib=ttq`;
  document.head.append(script);
  queue.page();
})();
