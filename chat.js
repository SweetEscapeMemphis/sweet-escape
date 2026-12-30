(function () {
  if (window.__sweetEscapeChatLoaded) return;
  window.__sweetEscapeChatLoaded = true;

  const ROOT_PATH = document.currentScript?.src
    ? new URL(".", document.currentScript.src).pathname
    : "/";
  const STORE = {
    address: "1674 Whitten Rd, Suite 106, Memphis, TN 38134",
    phoneLabel: "(901) 718-5812",
    phoneHref: "tel:+19017185812",
    directions: "https://share.google/4KF1GDH3zOARV0nm1",
    hours: "11 AM–10 PM every day.",
  };
  const GROUPS = [
    { key: "scoops", catalog: "SWEET_ESCAPE_FLAVORS", path: "scoops", label: "scoop" },
    { key: "yogurt", catalog: "SWEET_ESCAPE_YOGURT_FLAVORS", path: "yogurt", label: "frozen yogurt" },
    { key: "gelato", catalog: "SWEET_ESCAPE_GELATO_FLAVORS", path: "gelato", label: "gelato" },
  ];
  const catalogScripts = {
    SWEET_ESCAPE_FLAVORS: "data/flavors.js?v=20260905-1",
    SWEET_ESCAPE_YOGURT_FLAVORS: "data/yogurt-flavors.js?v=20260827-3",
    SWEET_ESCAPE_GELATO_FLAVORS: "data/gelato-flavors.js?v=20260827-3",
  };
  let catalogPromise;
  const STOCK_CACHE_MS = 60_000;
  let stockPromise;
  let cachedStock = null;
  let lastFocusedElement = null;

  const root = element("aside", "sweet-chat");
  root.setAttribute("aria-label", "Sweet Escape helper");
  if (document.querySelector(".mobile-action-bar")) root.classList.add("has-mobile-action-bar");

  const panel = element("section", "sweet-chat-panel");
  panel.id = "sweet-chat-panel";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "false");
  panel.setAttribute("aria-labelledby", "sweet-chat-title");

  const header = element("header", "sweet-chat-header");
  const avatar = element("span", "sweet-chat-avatar", "🍦");
  avatar.setAttribute("aria-hidden", "true");
  const heading = element("div", "sweet-chat-heading");
  const title = element("strong", "", "Sweet Escape helper");
  title.id = "sweet-chat-title";
  heading.append(title, element("span", "", "Menu, hours & store details"));
  const close = element("button", "sweet-chat-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close chat");
  header.append(avatar, heading, close);

  const messages = element("div", "sweet-chat-messages");
  messages.setAttribute("role", "log");
  messages.setAttribute("aria-live", "polite");
  messages.setAttribute("aria-relevant", "additions");

  const chips = element("div", "sweet-chat-chips");
  const quickQuestions = ["What’s in stock?", "Store hours", "Directions", "Allergy info"];
  quickQuestions.forEach((question) => {
    const chip = element("button", "sweet-chat-chip", question);
    chip.type = "button";
    chip.addEventListener("click", () => submitQuestion(question));
    chips.append(chip);
  });

  const form = element("form", "sweet-chat-form");
  const input = element("input", "sweet-chat-input");
  input.type = "text";
  input.name = "question";
  input.maxLength = 180;
  input.autocomplete = "off";
  input.placeholder = "Ask about flavors or your visit";
  input.setAttribute("aria-label", "Ask Sweet Escape a question");
  const send = element("button", "sweet-chat-send", "Send");
  send.type = "submit";
  form.append(input, send);

  const note = element("p", "sweet-chat-note", "For allergy safety, confirm the current container label with our team.");

  const launcher = element("button", "sweet-chat-launcher");
  launcher.type = "button";
  launcher.setAttribute("aria-controls", panel.id);
  launcher.setAttribute("aria-expanded", "false");
  const launcherMark = element("span", "sweet-chat-mark", "🍨");
  launcherMark.setAttribute("aria-hidden", "true");
  launcher.append(launcherMark, element("span", "", "Ask Sweet Escape"));

  panel.append(header, messages, chips, form, note);
  root.append(panel, launcher);
  document.body.append(root);

  addBotMessage([
    textPart("Hi! I can help with the latest menu, flavors, hours, directions, and store details."),
  ]);

  launcher.addEventListener("click", () => setOpen(panel.hidden));
  close.addEventListener("click", () => setOpen(false));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitQuestion(input.value);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) setOpen(false);
  });

  if (new URLSearchParams(window.location.search).get("chat") === "open") setOpen(true);

  function setOpen(open) {
    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) {
      lastFocusedElement = document.activeElement;
      window.requestAnimationFrame(() => input.focus());
      track("chat_open");
    } else {
      const target = lastFocusedElement instanceof HTMLElement ? lastFocusedElement : launcher;
      target.focus();
    }
  }

  async function submitQuestion(rawQuestion) {
    const question = rawQuestion.trim().replace(/\s+/g, " ");
    if (!question) return;
    input.value = "";
    addUserMessage(question);
    send.disabled = true;
    input.disabled = true;

    const response = await answerQuestion(question).catch(() => fallbackAnswer());
    addBotMessage(response);
    send.disabled = false;
    input.disabled = false;
    input.focus();
    track("chat_question", { question_topic: classifyQuestion(question) });
  }

  async function answerQuestion(question) {
    const normalized = normalize(question);

    const dietaryText = String(question).toLowerCase().replace(/[‐‑‒–—-]/g, " ").replace(/\s+/g, " ");
    if (/\b(?:vegan|vegetarian|kosher|halal|diabet(?:es|ic)|keto|celiac|lactose|eggs?|milk|dairy|allergens?|allerg(?:y|ies|ic)|gluten|wheat)\b|\b(?:no|without)\s+(?:added\s+)?(?:sugars?|nuts?|peanuts?|soy|eggs?|milk|dairy|animal products)\b|\b(?:sugars?|nuts?|peanuts?|soy|eggs?|animal products)[ -]?free\b|\b(?:low|zero)[ -](?:sugar|carb)\b|\bfree (?:of|from) (?:sugars?|nuts?|peanuts?|soy|eggs?|milk|dairy)\b|\bplant[ -]based\b|\bsugarless\b/i.test(dietaryText)) {
      const sugarNote = /sugar|diabet/i.test(dietaryText) ? " No sugar added does not mean sugar-free." : "";
      return [
        textPart(`I can’t confirm which current flavors meet that dietary request.${sugarNote} Please ask our team to verify the current container label before ordering.`),
        linkPart("Browse nutrition & allergens", "flavors.html#nutrition"),
        linkPart("Call the shop", STORE.phoneHref),
      ];
    }

    const asksAboutShopOffer =
      /\b(?:cake cones?|cones?|(?:cookie ice cream )?sandwich(?:es)?) (?:specials?|deals?|promos?|promotions?|offers?|discounts?)\b/.test(normalized) ||
      /\b(?:specials?|deals?|promos?|promotions?|offers?|discounts?) (?:for|on) (?:the |a )?(?:cake cones?|cones?|(?:cookie ice cream )?sandwich(?:es)?)\b/.test(normalized) ||
      /\b(?:year[- ]end (?:specials?|offers?|deals?)|(?:store|shop|special) offers?)\b/.test(normalized) ||
      /^(?:(?:are there|do you have|what are|whats) )?(?:any |the )?(?:current |todays )?(?:specials|deals|promos|promotions|discounts)(?: today| right now)?$/.test(normalized) ||
      (/\b(?:cake cones?|cones?|(?:cookie ice cream )?sandwich(?:es)?)\b/.test(normalized) &&
        /(?:\b99\s*¢|\b99\s*cents?\b|\$\s*(?:0?\.99|3\.99)(?!\d))/.test(question.toLowerCase()));
    const asksAboutIngredients = matches(normalized, ["allerg", "ingredient", "gluten", "peanut", "nut", "egg", "soy"]);
    if (asksAboutShopOffer && !asksAboutIngredients && !/\b(?:rewards?|loyalty|points|free scoop)\b/.test(normalized)) {
      return [
        textPart("See our Visit page for any posted shop offers, dates, and hours."),
        linkPart("Check visit details", "visit.html"),
      ];
    }

    const doorDash = /\bdoor[ -]?dash\b/.test(normalized);
    const uberEats = /\buber[ -]?eats\b/.test(normalized);
    const marketplaceHours = /\b(?:hours?|open(?:s|ing)?|clos(?:e|es|ed|ing)|cut[- ]?off|how late|what time.*(?:stop|start))\b/.test(normalized);
    if (doorDash !== uberEats && marketplaceHours && !asksAboutIngredients &&
        !/\b(?:cakes?|prices?|pricing|cost|how much|rewards?|loyalty|points|my|our order|order status|track(?:ing)?|arrival|arriv(?:e|es|ing)|driver|wrong|missing|refund|cancel(?:led)?|order number)\b/.test(normalized)) {
      return [
        textPart("Marketplace hours can differ from walk-in hours and depend on your address or pickup selection. Check the Sweet Escape listing for current availability."),
        doorDash
          ? linkPart("Check Sweet Escape on DoorDash", "https://www.doordash.com/store/sweet-escape-memphis-52781043/", true)
          : linkPart("Check Sweet Escape on Uber Eats", "https://www.ubereats.com/store/sweet-escape/kLaLE1JVUQGmHkLP8ZxYJg", true),
      ];
    }

    const asksOrderingHours =
      /\b(?:pick[- ]?up|delivery|online order(?:ing|s)?)\b/.test(normalized) &&
      /\b(?:hours?|times?|open(?:s|ing)?|clos(?:e|es|ed|ing)|cut[- ]?off|how late)\b/.test(normalized) &&
      !asksAboutIngredients &&
      !/\b(?:cakes?|prices?|pricing|cost|rewards?|loyalty|points|(?:my|our) order|(?:my|our) (?:online|pickup|delivery) order|order status|track(?:ing)?|doordash|uber eats)\b/.test(normalized);
    if (asksOrderingHours) {
      return [
        textPart("Walk-in hours are 11 AM–10 PM daily. Check the ordering menu for current pickup and delivery hours."),
        linkPart("Open the ordering menu", "https://order.online/business/sweet-escape-25354478", true),
      ];
    }

    if (matches(normalized, ["hour", "open", "close", "closing", "time"])) {
      return [textPart(STORE.hours), linkPart("Plan your visit", "visit.html")];
    }

    if (/^(?:(?:(?:how (?:do|can) i|where can i|can i) )?order online|(?:do you (?:deliver|offer delivery)|can i get delivery|delivery menu|pickup menu|pick-up menu|pickup and delivery menu))(?: please)?$/.test(normalized)) {
      return [
        textPart("Open our Whitten Road ordering menu to check pickup and delivery options."),
        linkPart("Open the ordering menu", "https://order.online/business/sweet-escape-25354478", true),
      ];
    }

    if (matches(normalized, ["where", "address", "location", "direction", "map", "get there"])) {
      return [textPart(`We’re at ${STORE.address}.`), linkPart("Open directions", STORE.directions, true)];
    }

    if (matches(normalized, ["phone", "call", "contact", "number"])) {
      return [textPart(`Call us at ${STORE.phoneLabel}.`), linkPart("Call Sweet Escape", STORE.phoneHref)];
    }

    if (/^(?:peanut butter cookie(?: dough)? sundae|peanut butter cookie dough)$/.test(normalized)) {
      return [
        textPart("Our Peanut Butter Cookie Dough Sundae contains peanuts. Ask the shop about ingredients and shared equipment."),
        linkPart("See the sundae and check the menu", "specialties/peanut-butter-cookie-dough-sundae/"),
        linkPart("Call the shop", STORE.phoneHref),
      ];
    }

    if (
      matches(normalized, ["allerg", "ingredient", "gluten", "peanut", "nut", "egg", "soy"]) ||
      /\b(?:milk|dairy)\b/.test(normalized)
    ) {
      return [
        textPart("Recipes and labels can change. Check the published nutrition details, then ask our team to verify the current container label before ordering."),
        linkPart("Browse nutrition & allergens", "flavors.html#nutrition"),
        linkPart("Call the shop", STORE.phoneHref),
      ];
    }

    const asksToOrderCelebrationCake =
      /\b(?:order|buy|reserve|pick up) (?:an? |the )(?:birthday|celebration) cakes?\b|\bmake (?:an? |the )?(?:birthday|celebration) cakes?\b/.test(normalized) &&
      !/\b(?:birthday|celebration) cakes? (?:ice cream|frozen yogurt|froyo|gelato|scoops?|flavors?|in a cone)\b/.test(normalized);
    if (asksToOrderCelebrationCake || /\bice cream cakes?\b(?! cones?\b)|\b(?:birthday|celebration) cake (?:pickup|order|for|prices?)\b|^(?:cakes?|cake pickup)$/.test(normalized)) {
      return [
        textPart("Call or stop by with your date and guest count to check cake options, pricing and pickup."),
        linkPart("Ice cream cakes", "ice-cream-cakes.html"),
        linkPart("Call the shop", STORE.phoneHref),
      ];
    }

    if (matches(normalized, ["price", "cost", "how much", "pricing"])) {
      return [
        textPart("For current pricing, please call the shop—this helper won’t guess at prices."),
        linkPart(`Call ${STORE.phoneLabel}`, STORE.phoneHref),
      ];
    }

    if (matches(normalized, ["reward", "loyalty", "points", "free scoop"])) {
      return [textPart("You can see how Sweet Escape Rewards works on our rewards page."), linkPart("View rewards", "rewards.html")];
    }

    if (/\bmilkshakes?\b/.test(normalized)) {
      return [textPart("Choose up to three available ice cream flavors for a shake."), linkPart("See milkshake pairings", "milkshakes.html")];
    }

    if (/\bblondies?\b/.test(normalized)) {
      return [textPart("Try a blondie with a scoop of ice cream or gelato."), linkPart("Check the Blondie Sundae", "specialties/blondie-sundae/")];
    }

    if (matches(normalized, ["special", "cookie", "brownie", "nacho", "dubai", "sundae"])) {
      const flavorResult = await flavorAnswer(question);
      if (flavorResult) return flavorResult;
      return [textPart("Browse our loaded treats, warm bases, ice cream nachos, shakes, and other specialties."), linkPart("See specialties", "specialties.html")];
    }

    if (matches(normalized, ["stock", "menu", "flavor", "ice cream", "yogurt", "gelato", "sorbet", "vegan", "recommend", "have", "available"])) {
      return (await flavorAnswer(question)) || (await stockSummary());
    }

    const flavorResult = await flavorAnswer(question);
    return flavorResult || fallbackAnswer();
  }

  async function stockSummary() {
    const { stock, catalogs } = await loadStoreData();
    if (!validStock(stock) || GROUPS.some((group) => !catalogs[group.catalog]?.flavors?.length)) return unverifiedMenu();
    const available = GROUPS.map((group) => {
      const all = catalogs[group.catalog].flavors;
      const ids = availableIds(stock, group.key, all);
      return all.filter((flavor) => ids.has(flavor.id));
    });
    const [scoops, machineFlavors, gelato] = available;
    const sorbets = machineFlavors.filter((flavor) => flavor.category === "Sorbet").length;
    const yogurts = machineFlavors.length - sorbets;
    const total = available.reduce((sum, flavors) => sum + flavors.length, 0);
    return [
      textPart(`The latest published menu lists ${total} flavors: ${scoops.length} scoop flavors, ${yogurts} frozen yogurt choices, ${sorbets} self-serve sorbet choices, and ${gelato.length} gelato or sorbetto choices. Flavors can change.`),
      linkPart("See the latest menu", "stock.html"),
    ];
  }

  async function flavorAnswer(question) {
    const { stock, catalogs } = await loadStoreData();
    if (!validStock(stock)) return unverifiedMenu();
    const exact = exactFlavorAnswer(question, stock, catalogs);
    if (exact) return exact;
    const words = meaningfulWords(question);
    const dietaryQuery = matches(normalize(question), ["sorbet", "sorbetto"]);
    const matchesByScore = [];

    GROUPS.forEach((group) => {
      const flavors = catalogs[group.catalog]?.flavors || [];
      const inStock = availableIds(stock, group.key, flavors);
      flavors.forEach((flavor) => {
        if (!inStock.has(flavor.id)) return;
        const haystack = normalize([
          flavor.name,
          flavor.category,
          flavor.description,
          JSON.stringify(flavor.allergens || ""),
        ].filter(Boolean).join(" "));
        let score = words.reduce((sum, word) => sum + (haystack.includes(word) ? 1 : 0), 0);
        if (/\bsorbet(?:to)?\b/.test(normalize(question)) && /\bsorbet(?:to)?\b/.test(haystack)) score += 3;
        if (score > 0) matchesByScore.push({ flavor, group, score });
      });
    });

    matchesByScore.sort((a, b) => b.score - a.score || a.flavor.name.localeCompare(b.flavor.name));
    const best = matchesByScore.slice(0, 5);
    if (!best.length) {
      if (dietaryQuery) {
        return [
          textPart("I don’t see a matching choice on the latest published menu. Availability and labels can change, so please see the latest menu or call us before visiting."),
          linkPart("See the latest menu", "stock.html"),
          linkPart("Call the shop", STORE.phoneHref),
        ];
      }
      return null;
    }

    const names = best.map(({ flavor, group }) => {
      const sharedName = best.some((match) =>
        match.flavor.name === flavor.name && match.group.key !== group.key
      );
      return sharedName ? `${flavor.name} (${group.label})` : flavor.name;
    });
    const lead = names.length === 1
      ? `${names[0]} is on the latest published menu.`
      : `I found these on the latest published menu: ${formatList(names)}.`;
    const firstName = best[0].flavor.name;
    const details = best.flatMap(({ flavor, group }, index) =>
      flavor.name === firstName
        ? [linkPart(names[index], `${group.path}/${flavor.id}/`)]
        : []
    );
    return [
      textPart(lead),
      ...details,
      linkPart("See the latest menu", "stock.html"),
    ];
  }

  function exactFlavorAnswer(question, stock, catalogs) {
    const query = ` ${normalize(question)} `;
    const known = GROUPS.flatMap((group) => {
      const flavors = catalogs[group.catalog]?.flavors || [];
      const inStock = availableIds(stock, group.key, flavors);
      return flavors.map((flavor) => ({
        flavor, group, name: normalize(flavor.name), available: inStock.has(flavor.id),
      }));
    });
    const names = [...new Set(known.map(({ name }) => name))]
      .filter((name) => name && query.includes(` ${name} `))
      .sort((a, b) => b.length - a.length);
    const exact = names[0];
    // Do not reinterpret a comparison between separately named products as a single match.
    if (!exact || names.some((name) => !` ${exact} `.includes(` ${name} `))) return null;
    const rest = query.replace(` ${exact} `, " ");
    const qualifiers = [
      /\b(?:scoops?|ice cream)\b/.test(rest) ? "scoops" : "",
      /\b(?:yogurt|froyo)\b/.test(rest) ? "yogurt" : "",
      /\bgelato\b/.test(rest) ? "gelato" : "",
    ].filter(Boolean);
    if (qualifiers.length > 1) return null;
    const all = known.filter(({ name }) => name === exact);
    // Only disambiguate names shared by different product groups.
    if (new Set(all.map(({ group }) => group.key)).size < 2) return null;
    const group = GROUPS.find(({ key }) => key === qualifiers[0]);
    const choices = group ? all.filter(({ group: itemGroup }) => itemGroup.key === group.key) : all;
    const menu = linkPart("See the latest menu", "stock.html");
    const listed = choices.filter(({ available }) => available);
    if (!listed.length) {
      if (group) return [textPart(`${all[0].flavor.name} is not listed as a ${group.label} on the latest published menu.`), menu];
      return [textPart(`${all[0].flavor.name} is not listed on the latest published menu.`), menu];
    }
    const label = ({ flavor, group: itemGroup }) => `${flavor.name} (${itemGroup.label})`;
    const lead = listed.length === 1
      ? `${label(listed[0])} is on the latest published menu.`
      : `I found these on the latest published menu: ${formatList(listed.map(label))}.`;
    return [textPart(lead), ...listed.map((item) => linkPart(label(item), `${item.group.path}/${item.flavor.id}/`)), menu];
  }

  async function loadStoreData() {
    const [stock] = await Promise.all([loadStock(), loadCatalogs()]);
    const catalogs = Object.fromEntries(Object.keys(catalogScripts).map((name) => [name, window[name] || { flavors: [] }]));
    return { stock, catalogs };
  }

  function loadStock() {
    if (cachedStock && Date.now() < cachedStock.expiresAt) {
      return Promise.resolve(cachedStock.data);
    }
    if (!stockPromise) {
      stockPromise = fetch(`${ROOT_PATH}data/stock.json`, { cache: "no-store" })
        .then((response) => {
          if (!response.ok) throw new Error("Stock unavailable");
          return response.json();
        })
        .then((data) => {
          if (!validStock(data)) return null;
          cachedStock = { data, expiresAt: Date.now() + STOCK_CACHE_MS };
          return data;
        })
        .catch(() => null)
        .finally(() => { stockPromise = null; });
    }
    return stockPromise;
  }

  function loadCatalogs() {
    if (!catalogPromise) {
      catalogPromise = Promise.all(Object.entries(catalogScripts).map(([globalName, path]) => {
        if (window[globalName]) return Promise.resolve();
        return new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = `${ROOT_PATH}${path}`;
          script.onload = resolve;
          script.onerror = reject;
          document.head.append(script);
        });
      }));
    }
    return catalogPromise;
  }

  function validStock(stock) {
    return GROUPS.every(({ key }) => stock?.[key] === "*" || (
      Array.isArray(stock?.[key]) && stock[key].every((id) => typeof id === "string" && id.trim())
    ));
  }

  function unverifiedMenu() {
    return [textPart("I can’t verify the current published menu. Please check the menu or call the shop."),
      linkPart("See the latest menu", "stock.html"), linkPart("Call the shop", STORE.phoneHref)];
  }

  function availableIds(stock, groupKey, flavors) {
    const values = stock?.[groupKey];
    return new Set(values === "*" ? flavors.map((flavor) => flavor.id) : Array.isArray(values) ? values : []);
  }

  function fallbackAnswer() {
    return [
      textPart("I can help with the latest menu, flavor searches, hours, directions, rewards, or allergy information. For anything else, our team is happy to help by phone."),
      linkPart("See the latest menu", "stock.html"),
      linkPart(`Call ${STORE.phoneLabel}`, STORE.phoneHref),
    ];
  }

  function addUserMessage(message) {
    const bubble = element("div", "sweet-chat-message");
    bubble.dataset.author = "you";
    bubble.append(element("p", "", message));
    messages.append(bubble);
    scrollToLatest();
  }

  function addBotMessage(parts) {
    const bubble = element("div", "sweet-chat-message");
    bubble.dataset.author = "helper";
    parts.forEach((part) => bubble.append(part));
    messages.append(bubble);
    scrollToLatest();
  }

  function textPart(text) {
    return element("p", "", text);
  }

  function linkPart(label, href, external) {
    const paragraph = element("p");
    const link = element("a", "", label);
    link.href = href.startsWith("http") || href.startsWith("tel:") ? href : `${ROOT_PATH}${href}`;
    if (external) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    paragraph.append(link);
    return paragraph;
  }

  function scrollToLatest() {
    window.requestAnimationFrame(() => {
      messages.scrollTop = messages.scrollHeight;
    });
  }

  function normalize(value) {
    return String(value).toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9-]+/g, " ").trim();
  }

  function meaningfulWords(question) {
    const ignored = new Set(["a", "an", "and", "any", "are", "available", "do", "flavor", "flavors", "have", "i", "in", "is", "of", "on", "the", "today", "you"]);
    return [...new Set(normalize(question).split(" ").filter((word) => word.length > 2 && !ignored.has(word)))];
  }

  function matches(value, needles) {
    return needles.some((needle) => value.includes(needle));
  }

  function formatList(items) {
    if (items.length < 2) return items[0] || "";
    if (items.length === 2) return `${items[0]} and ${items[1]}`;
    return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
  }

  function classifyQuestion(question) {
    const value = normalize(question);
    if (matches(value, ["hour", "open", "close", "time"])) return "hours";
    if (matches(value, ["address", "location", "direction", "map"])) return "location";
    if (/\bwheat\b/.test(value) || matches(value, ["allerg", "ingredient", "gluten", "nut", "dairy"])) return "allergens";
    if (matches(value, ["stock", "menu", "flavor", "cream", "yogurt", "gelato", "sorbet", "vegan"])) return "menu";
    return "other";
  }

  function track(eventName, parameters = {}) {
    if (typeof window.gtag !== "function") return;
    window.gtag("event", eventName, { page_path: window.location.pathname, ...parameters });
  }

  function element(tagName, className, text) {
    const node = document.createElement(tagName);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
})();
