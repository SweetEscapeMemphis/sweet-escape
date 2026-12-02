(function () {
  // Public Google Apps Script web app URL. An empty value keeps signup controls hidden.
  const endpoint = "https://script.google.com/macros/s/AKfycbx1Q6FVrXhLL7PAGb5EpQIonuL8jigUzVyYI1B_pg03b77gA4UWHGs7eNSjtdBw6nzb4g/exec";
  if (!endpoint) return;

  document.documentElement.classList.add("restock-enabled");
  let dialog;
  let openedBy;

  document.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-restock-item]");
    if (!button) return;
    if (!dialog) dialog = buildDialog();
    openedBy = button;
    dialog.querySelector("form").reset();
    dialog.querySelector("[name='item']").value = button.dataset.restockItem;
    dialog.querySelector("[data-restock-title]").textContent = `Get a stock alert for ${button.dataset.restockName}`;
    dialog.showModal();
  });

  function buildDialog() {
    const modal = document.createElement("dialog");
    modal.className = "restock-dialog";
    modal.setAttribute("aria-labelledby", "restock-title");
    modal.innerHTML = `
      <button class="restock-close" type="button" aria-label="Close stock alert">&times;</button>
      <h2 id="restock-title" data-restock-title></h2>
      <p>Confirm your email to get a one-time alert the next time this item comes into stock on the live menu.</p>
      <form method="post">
        <input type="hidden" name="action" value="signup">
        <input type="hidden" name="item">
        <div hidden><label>Leave this blank <input name="website" tabindex="-1" autocomplete="off"></label></div>
        <label for="restock-email">Email address</label>
        <input id="restock-email" type="email" name="email" autocomplete="email" maxlength="254" required autofocus>
        <button class="restock-submit" type="submit">Send confirmation email</button>
      </form>`;
    modal.querySelector("form").action = endpoint;
    modal.querySelector(".restock-close").addEventListener("click", () => modal.close());
    modal.addEventListener("close", () => openedBy?.focus());
    document.body.append(modal);
    return modal;
  }
})();
