(function () {
  if (window.sweetEscapeAnalyticsAttached) return;
  window.sweetEscapeAnalyticsAttached = true;

  const menuDestinations = new Set([
    "/stock.html",
    "/flavors.html",
    "/yogurt.html",
    "/gelato.html",
    "/specialties.html",
    "/milkshakes.html",
    "/ice-cream-cakes.html",
    "/item-directory.html",
  ]);
  const placeId = "ChIJBRpy6fudf4gRADWgBnrQIoU";
  const routeStarts = new Set(["shelby_farms", "cordova_library", "wolfchase", "bartlett", "sycamore_view"]);
  const menuSections = new Set(["scoops", "yogurt", "gelato", "specialties"]);
  const officialSocialHosts = new Set(["www.instagram.com", "www.tiktok.com", "www.facebook.com"]);

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link) return;

    const destination = new URL(link.href, window.location.href);
    const eventName = link.dataset.analyticsEvent || eventNameFor(destination);
    if (!eventName) return;
    if (destination.origin === window.location.origin && destination.pathname === window.location.pathname && !destination.hash) return;

    // These are fixed public shortcuts. Never send an address or a visitor's location.
    const route = link.dataset.routeStart;
    const section = destination.searchParams.get("type");
    track(eventName, {
      link_text: (routeStarts.has(route) ? link.firstChild?.textContent ?? link.textContent : link.textContent)
        .trim().replace(/\s+/g, " ").slice(0, 80),
      link_url: eventUrl(destination),
      ...(eventName === "directions_click" && destination.hostname === "www.google.com" &&
        destination.pathname === "/maps/dir/" && destination.searchParams.get("destination_place_id") === placeId &&
        routeStarts.has(route) && { route_start: route }),
      ...(eventName === "menu_view" && destination.pathname === "/stock.html" &&
        menuSections.has(section) && { menu_section: section }),
      ...(eventName === "google_reviews_click" && { review_action: isReviewWritingLink(destination) ? "write" : "read" }),
    });
  });

  const product = window.location.pathname.match(/^\/(scoops|yogurt|gelato|specialties)\/([a-z0-9-]+)\/(?:index\.html)?$/);
  if (product) {
    const [, category, id] = product;
    const item = document.querySelector("[data-item-status]")?.dataset;
    if (item?.group === category && item.itemId === id) track("product_view", { item_category: category, item_id: id });
  }

  function track(name, parameters) {
    if (typeof window.gtag !== "function") return;
    window.gtag("event", name, {
      ...parameters,
      page_path: window.location.pathname,
      page_location: eventUrl(window.location),
      transport_type: "beacon",
    });
  }

  function eventUrl(destination) {
    if (destination.protocol === "tel:") return destination.href;
    if (!["https:", "http:"].includes(destination.protocol)) return destination.protocol;
    const url = new URL(destination);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    if (destination.hostname === "www.google.com" && destination.pathname === "/maps/dir/" &&
        destination.searchParams.get("api") === "1" && destination.searchParams.get("destination_place_id") === placeId) {
      url.searchParams.set("api", "1");
      url.searchParams.set("destination_place_id", placeId);
    }
    if (destination.origin === window.location.origin && /^#[a-z][a-z0-9-]*$/.test(destination.hash)) {
      url.hash = destination.hash;
    }
    return url.href;
  }

  function isReviewWritingLink(destination) {
    return (destination.hostname === "g.page" && destination.pathname === "/r/CQA1oAZ60CKFEBM/review") ||
      (destination.hostname === "search.google.com" && destination.pathname === "/local/writereview");
  }

  function eventNameFor(destination) {
    if (destination.protocol === "tel:") return "phone_click";
    if (destination.origin === window.location.origin && destination.pathname === "/visit.html" &&
        destination.hash === "#directions") return "visit_planner_click";
    if (isReviewWritingLink(destination)) return "google_reviews_click";
    if (destination.hostname === "www.google.com" && destination.pathname.startsWith("/maps/contrib/")) return "google_reviews_click";
    if (destination.hostname === "order.online" && destination.pathname.startsWith("/business/sweet-escape-")) return "order_online_click";
    if (officialSocialHosts.has(destination.hostname)) return "social_click";
    if (destination.hostname === "www.google.com" && destination.pathname.startsWith("/maps/search/") &&
        destination.searchParams.get("query_place_id") === placeId) return "business_profile_click";
    if (
      destination.hostname === "share.google" ||
      destination.hostname === "maps.google.com" ||
      (destination.hostname === "www.google.com" && /^\/maps(?:\/|$)/.test(destination.pathname))
    ) {
      return "directions_click";
    }

    if (
      destination.origin === window.location.origin &&
      (menuDestinations.has(destination.pathname) && destination.hash !== "#top")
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
  script.src = new URL("chat.js?v=20261230-marketplace-hours", root).href;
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
