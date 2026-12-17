(function () {
  const status = document.querySelector("[data-item-status]");
  if (!status) return;

  const group = status.dataset.group;
  const itemId = status.dataset.itemId;
  if (!group || !itemId) return;

  fetch(`/data/stock.json?v=${Date.now()}`, { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("Stock unavailable");
      return response.json();
    })
    .then((stock) => {
      const groupStock = stock[group];
      if (groupStock !== "*" && !Array.isArray(groupStock)) {
        status.textContent = "Check with the shop for current availability";
        return;
      }
      const available = groupStock === "*" || (Array.isArray(groupStock) && groupStock.includes(itemId));
      status.textContent = available
        ? "Listed on the latest published menu"
        : "Not listed on the latest published menu";
      status.classList.remove("is-available", "is-unavailable");
      status.classList.add(available ? "is-available" : "is-unavailable");
    })
    .catch(() => {
      status.textContent = "Check with the shop for current availability";
    });
})();
