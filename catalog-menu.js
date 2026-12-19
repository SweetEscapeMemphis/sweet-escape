// Keep catalog totals separate from the shop's last published selection.
(async () => {
  const summary = document.querySelector("[data-menu-summary]");
  const store = window.SweetEscapeStock;
  if (!summary || !store) return;
  const stock = await store.load();
  if (!stock) return;
  const group = summary.dataset.menuSummary;
  const catalog = group === "yogurt" ? window.SWEET_ESCAPE_YOGURT_FLAVORS : window.SWEET_ESCAPE_GELATO_FLAVORS;
  if (!catalog) return;
  const ids = catalog.flavors.map((item) => item.id);
  const listed = store.idsFor(stock, group, ids);
  const count = ids.filter((id) => listed.has(id)).length;
  const updated = new Date(stock.updatedAt || NaN);
  if (!Number.isFinite(updated.getTime()) || updated > new Date()) return;
  const date = updated.toLocaleString("en-US", {
    timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
  summary.textContent = count + (count === 1 ? " flavor" : " flavors") +
    " listed on " + date + ". Selection may change.";
})();
