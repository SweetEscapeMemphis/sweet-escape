(function () {
  const stockUrl = "data/stock.json";
  const yogurtPreviewKey = "sweetEscapeYogurtPreview";
  let stockPromise = null;

  function load(options = {}) {
    const fresh = Boolean(options.fresh);
    if (stockPromise && !fresh) return stockPromise;

    const separator = stockUrl.includes("?") ? "&" : "?";
    const url = `${stockUrl}${separator}v=${Date.now()}`;
    stockPromise = fetch(url, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(`Stock request failed with ${response.status}`);
        return response.json();
      })
      .then(normalize)
      .catch(() => null);

    return stockPromise;
  }

  function normalize(value) {
    return {
      updatedAt: typeof value?.updatedAt === "string" ? value.updatedAt : null,
      scoops: normalizeGroup(value?.scoops),
      yogurt: normalizeGroup(value?.yogurt),
      yogurtPairs: normalizeYogurtPairs(value?.yogurtPairs),
      gelato: normalizeGroup(value?.gelato),
      specialties: value?.specialties === undefined ? undefined : normalizeGroup(value.specialties),
    };
  }

  function normalizeGroup(value) {
    if (value === "*") return "*";
    if (Array.isArray(value) && value.every((id) => typeof id === "string" && id.trim())) return value;
    throw new Error("Invalid stock group");
  }

  function idsFor(stock, group, allIds) {
    const value = stock?.[group];
    return new Set(value === "*" ? allIds : Array.isArray(value) ? value : []);
  }

  function normalizeYogurtPairs(value) {
    const pairs = [];
    const seen = new Set();
    for (const pair of Array.isArray(value) ? value : []) {
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const [first, second] = pair;
      if (typeof first !== "string" || typeof second !== "string" || !first || !second || first === second) continue;
      const key = JSON.stringify([first, second].sort());
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push([first, second]);
    }
    return pairs;
  }

  function saveYogurtPreview(yogurt, yogurtPairs) {
    localStorage.setItem(yogurtPreviewKey, JSON.stringify({ yogurt, yogurtPairs }));
  }

  function readYogurtPreview() {
    try {
      const draft = JSON.parse(localStorage.getItem(yogurtPreviewKey));
      if (Array.isArray(draft?.yogurt)) {
        return { yogurt: normalizeGroup(draft.yogurt), yogurtPairs: normalizeYogurtPairs(draft.yogurtPairs) };
      }
    } catch {
      // Storage may be disabled or contain an older draft format.
    }
    return null;
  }

  function availableScoops(stock) {
    const scoopFlavors = window.SWEET_ESCAPE_FLAVORS?.flavors || [];
    if (!stock || !scoopFlavors.length) return null;
    const pngScoopIds = new Set(["udderly-chocolate", "rocky-road"]);
    const scoopIds = idsFor(
      stock,
      "scoops",
      scoopFlavors.map((flavor) => flavor.id)
    );
    return scoopFlavors
      .filter((flavor) => scoopIds.has(flavor.id))
      .map((flavor) => {
        const extension = pngScoopIds.has(flavor.id) ? "png" : "webp";
        return {
          id: flavor.id,
          name: flavor.name,
          category: flavor.category,
          type: "Scoops",
          image: flavor.nutritionSource ? `assets/scoops/generated/${flavor.id}.png` : flavor.imageUrl || `assets/scoops/responsive/${flavor.id}-300.${extension}`,
          srcset: flavor.nutritionSource || flavor.imageUrl ? "" : `assets/scoops/responsive/${flavor.id}-300.${extension} 300w, assets/scoops/responsive/${flavor.id}-600.${extension} 600w`,
          width: 600,
          height: 600,
          href: `/scoops/${flavor.id}/`,
        };
      });
  }

  function availableItems(stock) {
    const scoopFlavors = window.SWEET_ESCAPE_FLAVORS?.flavors || [];
    const yogurtFlavors = window.SWEET_ESCAPE_YOGURT_FLAVORS?.flavors || [];
    const gelatoFlavors = window.SWEET_ESCAPE_GELATO_FLAVORS?.flavors || [];
    const specialties = window.SWEET_ESCAPE_SPECIALTIES?.items || [];
    if (!stock || !scoopFlavors.length || !yogurtFlavors.length || !gelatoFlavors.length ||
        (stock.specialties !== undefined && !specialties.length)) return null;
    const yogurtIds = idsFor(
      stock,
      "yogurt",
      yogurtFlavors.map((flavor) => flavor.id)
    );
    const gelatoIds = idsFor(
      stock,
      "gelato",
      gelatoFlavors.map((flavor) => flavor.id)
    );
    const specialtyIds = idsFor(stock, "specialties", specialties.map((item) => item.id));
    return [
      ...availableScoops(stock),
      ...yogurtFlavors
        .filter((flavor) => yogurtIds.has(flavor.id))
        .map((flavor) => ({
          id: flavor.id,
          name: flavor.name,
          category: flavor.category,
          type: "Yogurt",
          image: flavor.image,
          width: 600,
          height: 600,
          href: `/yogurt/${flavor.id}/`,
        })),
      ...gelatoFlavors
        .filter((flavor) => gelatoIds.has(flavor.id))
        .map((flavor) => ({
          id: flavor.id,
          name: flavor.name,
          category: flavor.category,
          type: "Gelato",
          image: flavor.image,
          width: 512,
          height: 512,
          href: `/gelato/${flavor.id}/`,
        })),
      ...specialties
        .filter((item) => specialtyIds.has(item.id))
        .map((item) => ({ ...item, type: "Specialties", href: `/specialties/${item.id}/` })),
    ];
  }

  window.SweetEscapeStock = { load, normalize, idsFor, availableScoops, availableItems, saveYogurtPreview, readYogurtPreview };
})();
