(async function () {
  const stockStore = window.SweetEscapeStock;
  const params = window.location?.search ? new URLSearchParams(window.location.search) : null;
  const draft = params?.get("preview") === "yogurt" ? stockStore?.readYogurtPreview() : null;
  const publishedStock = await stockStore?.load({ fresh: true });
  const stock = publishedStock && { ...publishedStock, ...draft };
  const items = stockStore?.availableItems(stock);
  if (!items) {
    document.querySelector("#stock-updated").textContent = "The menu couldn’t load. Try again in a few minutes.";
    return;
  }
  const grid = document.querySelector("#stock-grid");
  const search = document.querySelector("#stock-search");
  const catalogFallback = document.querySelector("#stock-catalog-fallback");
  const tabs = document.querySelector("#stock-tabs");
  const yogurtGuide = document.querySelector("#yogurt-machine-guide");
  const types = ["All", "Scoops", "Yogurt", "Gelato"];
  if (stock.specialties !== undefined) types.push("Specialties");
  const requestedType = params?.get("type");
  const state = { query: "", type: types.find((type) => type.toLowerCase() === requestedType) || "All" };
  const availableYogurt = new Map(items.filter((item) => item.type === "Yogurt").map((item) => [item.id, item]));
  const yogurtPairs = (stock.yogurtPairs ?? [])
    .filter((pair) => pair.every((id) => availableYogurt.has(id)))
    .map((pair) => pair.map((id) => availableYogurt.get(id)));
  const twistPartners = new Map();
  for (const [first, second] of yogurtPairs) {
    if (!twistPartners.has(first.id)) twistPartners.set(first.id, []);
    if (!twistPartners.has(second.id)) twistPartners.set(second.id, []);
    twistPartners.get(first.id).push(second.name);
    twistPartners.get(second.id).push(first.name);
  }

  document.querySelector("#stock-total").textContent = String(items.length);
  document.querySelector("#stock-scoop-count").textContent = String(items.filter((item) => item.type === "Scoops").length);
  document.querySelector("#stock-yogurt-count").textContent = String(items.filter((item) => item.type === "Yogurt").length);
  document.querySelector("#stock-gelato-count").textContent = String(items.filter((item) => item.type === "Gelato").length);
  document.querySelector("#stock-specialty-count").textContent = String(items.filter((item) => item.type === "Specialties").length);
  document.querySelector("#stock-specialty-summary").hidden = stock.specialties === undefined;
  // Use the shop's local date even if the visitor is in a different time zone.
  const now = new Date();
  const updated = new Date(stock.updatedAt || NaN);
  const dated = Number.isFinite(updated.getTime()) && updated <= now;
  const memphisDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago" });
  const today = dated && memphisDay.format(updated) === memphisDay.format(now);
  document.querySelector("#stock-updated").textContent = draft ? "Stock Manager preview"
    : !dated ? "The update time is unavailable. Today’s selection may differ."
    : today ? `Updated today at ${formatTime(updated)}.`
    : `Last updated ${formatDate(updated)}. Today’s selection may differ.`;

  buildTabs();
  render();
  // Count actual public renders once, including direct landings. menu_view tracks link clicks.
  if (!draft && params?.get("preview") !== "yogurt" && typeof window.gtag === "function") {
    window.gtag("event", "menu_display", {
      menu_section: state.type.toLowerCase(),
      menu_freshness: today ? "today" : dated ? "older" : "unknown",
    });
  }
  document.querySelector("[data-stock-summary]").hidden = false;
  search.disabled = false;
  // Do not remove a focused fallback while the shopper is using it.
  if (catalogFallback) {
    if (catalogFallback.contains(document.activeElement)) {
      catalogFallback.addEventListener("focusout", (event) => {
        if (!catalogFallback.contains(event.relatedTarget)) catalogFallback.hidden = true;
      });
    } else {
      catalogFallback.hidden = true;
    }
  }

  search.addEventListener("input", () => {
    state.query = normalizeSearch(search.value);
    render();
  });

  function normalizeSearch(value) {
    return value.toLowerCase().replace(/['‘’]/g, "").replace(/&/g, " and ").replace(/[-‐‑‒–—(),]/g, " ").replace(/\s+/g, " ").trim();
  }

  function buildTabs() {
    for (const type of types) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = type === "Yogurt" ? "Yogurt & sorbet" : type === "Gelato" ? "Gelato & sorbetto" : type;
      button.dataset.stockType = type;
      button.setAttribute("aria-pressed", String(type === state.type));
      button.addEventListener("click", () => {
        state.type = type;
        for (const control of tabs.querySelectorAll("button")) {
          control.setAttribute("aria-pressed", String(control.dataset.stockType === type));
        }
        render();
      });
      tabs.append(button);
    }
  }

  function render() {
    const yogurtNameQuery = state.query.match(/^(?:frozen yogurt|froyo) (.+)$|^(.+) (?:frozen yogurt|froyo)$/);
    const qualifiedYogurtName = yogurtNameQuery?.[1] || yogurtNameQuery?.[2] || "";
    // “Ice cream cake” is a dessert inquiry, not a scoop-name qualifier.
    const categoryFirstQuery = /^ice cream cakes?$/.test(state.query)
      ? null : state.query.match(/^(ice cream|gelato|sorbetto|sorbet) (.+)$/);
    const categoryLastQuery = state.query.match(/^(.+) (ice cream|gelato|sorbetto|sorbet)$/);
    const sandwichQuery = /^(?:(?:chocolate chip )?cookie (?:ice cream )?|ice cream )?sandwich(?:es)?$/.test(state.query);
    const filtered = items.filter((item) => {
      const matchesType = state.type === "All" || item.type === state.type;
      const yogurtAliases = item.type === "Yogurt" && ["Yogurt", "Nonfat", "No Sugar Added"].includes(item.category)
        ? " frozen yogurt froyo"
        : "";
      const matchesQuery = !state.query ||
        normalizeSearch(`${item.name} ${item.category} ${item.type}${yogurtAliases}`).includes(state.query);
      const matchesQualifiedYogurt = Boolean(yogurtAliases && qualifiedYogurtName &&
        normalizeSearch(item.name).includes(qualifiedYogurtName));
      const matchesCategoryFirst = Boolean(categoryFirstQuery &&
        (normalizeSearch(item.category) === categoryFirstQuery[1] ||
          (categoryFirstQuery[1] === "sorbet" && item.category === "Sorbetto")) &&
        normalizeSearch(item.name).includes(categoryFirstQuery[2]));
      const matchesCategoryLast = Boolean(categoryLastQuery &&
        normalizeSearch(item.category) === categoryLastQuery[2] &&
        normalizeSearch(item.name).includes(categoryLastQuery[1]));
      const matchesSandwich = sandwichQuery && item.type === "Specialties" && item.id === "cookie-ice-cream-sandwich";
      const matchesCookieCreamAlias =
        (item.type === "Yogurt" && item.id === "cookies-n-cream" &&
          qualifiedYogurtName === "cookies and cream") ||
        (item.type === "Gelato" && item.id === "traditional-cookies-cream" &&
          /^(?:gelato (?:traditional )?cookies n cream|(?:traditional )?cookies n cream gelato)$/.test(state.query));
      return matchesType && (matchesQuery || matchesQualifiedYogurt || matchesCategoryFirst || matchesCategoryLast || matchesSandwich || matchesCookieCreamAlias);
    });

    grid.innerHTML = "";
    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "stock-empty";
      const dessertQuery = state.query.replace(/\bcake cones?\b/g, " ");
      const special = /\b(cakes?|roses?|rose cones?)\b/.test(dessertQuery);
      if (special) {
        const cake = /\bcakes?\b/.test(dessertQuery);
        const link = document.createElement("a");
        link.href = cake ? "/ice-cream-cakes.html" : "/specialties.html#rose-cone";
        link.textContent = cake ? "Ice Cream Cake" : "Rose Cone";
        const call = document.createElement("a");
        call.href = "tel:+19017185812";
        call.textContent = "(901) 718-5812";
        empty.append("For ", link, " availability, call ", call, ".");
      } else {
        empty.textContent = items.length
          ? "No items match that search in this menu."
          : "No items are listed. Please check back soon.";
        const sundae = window.SWEET_ESCAPE_SPECIALTIES?.items.find((item) =>
          item.builderBase && state.query.length >= 4 && normalizeSearch(item.name).startsWith(state.query)
        );
        if (sundae) {
          const link = document.createElement("a");
          link.href = "/specialties/" + sundae.id + "/";
          link.textContent = sundae.name;
          empty.append(" See the ", link, " for pairings and availability.");
        } else if (items.length && /\bmilkshakes?\b/.test(state.query)) {
          const link = document.createElement("a");
          link.href = "/milkshakes.html";
          link.textContent = "See the milkshakes menu";
          empty.append(" ", link, ".");
        }
      }
      grid.append(empty);
      return;
    }

    let lastType = "";
    for (const item of filtered) {
      if (item.type !== lastType) {
        const heading = document.createElement("h3");
        heading.className = "stock-group-heading";
        heading.textContent = {
          Scoops: "Scoop flavors", Yogurt: "Frozen yogurt & sorbet", Gelato: "Gelato & sorbetto", Specialties: "Specialties",
        }[item.type];
        grid.append(heading);
        if (item.type === "Yogurt" && yogurtGuide?.content && !state.query) {
          grid.append(buildYogurtGuide());
        }
        lastType = item.type;
      }

      const card = document.createElement("article");
      card.className = "stock-card";
      const partners = item.type === "Yogurt" ? twistPartners.get(item.id) : null;
      const pairing = partners?.length ? `Twist with ${partners.join(" or ")}` : "No twist listed";
      card.innerHTML = `
        <a class="stock-card-link" href="${escapeHTML(item.href)}">
        <div class="stock-card-image">
          <img src="${escapeHTML(item.image)}"${item.srcset ? ` srcset="${escapeHTML(item.srcset)}" sizes="(max-width: 720px) 42vw, 210px"` : ""} alt="${escapeHTML(item.name)}" width="${item.width}" height="${item.height}" loading="lazy" decoding="async">
        </div>
        <div class="stock-card-copy">
          <span class="stock-status">${draft ? "Preview" : today ? '<i aria-hidden="true"></i>In stock' : "On latest menu"}</span>
          <h3>${escapeHTML(item.name)}</h3>
          <p>${item.type === "Yogurt" && item.category === "Sorbet" ? "Sorbet" : item.type === "Gelato" && item.category === "Sorbetto" ? "Sorbetto" : `${escapeHTML(item.type)} · ${escapeHTML(item.category)}`}</p>
          ${item.type === "Yogurt" ? `<p class="stock-card-pairing${partners ? " has-twist" : ""}">${escapeHTML(pairing)}</p>` : ""}
        </div>
        </a>
        ${draft ? "" : `<button class="restock-button" type="button" data-restock-item="${escapeHTML(item.href.slice(1, -1))}" data-restock-name="${escapeHTML(item.name)}" aria-label="Notify me when ${escapeHTML(item.name)} is in stock">Notify me</button>`}
      `;
      grid.append(card);
    }
  }

  function buildYogurtGuide() {
    const guide = yogurtGuide.content.cloneNode(true);
    const container = guide.querySelector(".yogurt-machine-pairs");
    if (draft) {
      const notice = document.createElement("p");
      notice.className = "yogurt-machine-example";
      notice.textContent = "Stock Manager preview";
      container.before(notice);
    }
    if (!yogurtPairs.length) {
      container.textContent = "No twist combinations on this menu.";
      return guide;
    }

    for (const [first, second] of yogurtPairs) {
      const options = document.createElement("ul");
      options.className = "yogurt-machine-options";
      options.setAttribute("aria-label", `${first.name} and ${second.name} machine choices`);
      options.innerHTML = `
        <li><span class="yogurt-machine-label">Flavor 1</span><a href="${escapeHTML(first.href)}">${escapeHTML(first.name)}</a></li>
        <li class="yogurt-machine-twist"><span class="yogurt-machine-label">Twist (mix)</span><strong>${escapeHTML(first.name)} + ${escapeHTML(second.name)}</strong></li>
        <li><span class="yogurt-machine-label">Flavor 2</span><a href="${escapeHTML(second.href)}">${escapeHTML(second.name)}</a></li>
      `;
      container.append(options);
    }
    return guide;
  }

  function formatTime(date) {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", timeZoneName: "short",
    }).format(date);
  }

  function formatDate(date) {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date) + " at " + formatTime(date);
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>'"]/g, (character) => {
      const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" };
      return entities[character];
    });
  }
})();
