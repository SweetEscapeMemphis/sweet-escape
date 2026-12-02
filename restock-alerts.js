import { submitRestock } from "./restock-client.js?v=1";

(function () {
  document.documentElement.classList.add("restock-enabled");
  let dialog;
  let openedBy;
  let account;
  let requestNumber = 0;

  document.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-restock-item]");
    if (!button) return;
    if (!dialog) dialog = buildDialog();
    openedBy = button;
    const form = dialog.querySelector("form");
    form.reset();
    form.hidden = false;
    form.elements.namedItem("item").value = button.dataset.restockItem;
    dialog.querySelector("[data-restock-title]").textContent = `Get a stock alert for ${button.dataset.restockName}`;
    dialog.querySelector("[data-restock-message]").textContent = "";
    useAccount(null);
    dialog.showModal();
    checkAccount(++requestNumber);
  });

  async function checkAccount(request) {
    try {
      const { getAccountAuth } = await import("/account/firebase-auth.js?v=1");
      const { auth } = await getAccountAuth();
      await auth.authStateReady();
      const user = auth.currentUser;
      const email = dialog.querySelector("form").elements.email;
      if (request !== requestNumber || !dialog.open || email.value || !user?.emailVerified || !user.email) return;
      const moveFocus = document.activeElement === email;
      useAccount({ auth, user });
      if (moveFocus) dialog.querySelector(".restock-submit").focus();
    } catch {
      // The email form also works when account sign-in is unavailable.
    }
  }

  function useAccount(value) {
    account = value;
    const form = dialog.querySelector("form");
    const submit = form.querySelector(".restock-submit");
    form.querySelector("[data-restock-guest-label]").hidden = Boolean(account);
    form.querySelector("[data-restock-account]").hidden = !account;
    form.querySelector("[data-restock-account-email]").textContent = account?.user.email ?? "";
    form.elements.email.hidden = Boolean(account);
    form.elements.email.disabled = Boolean(account);
    form.elements.action.value = account ? "account-signup" : "signup";
    submit.textContent = account ? "Send confirmation to my account email" : "Send confirmation email";
    submit.disabled = false;
  }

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
        <label for="restock-email" data-restock-guest-label>Email address</label>
        <input id="restock-email" type="email" name="email" autocomplete="email" maxlength="254" required autofocus>
        <div class="restock-account" data-restock-account hidden>
          <strong>Account email</strong>
          <div data-restock-account-email></div>
        </div>
        <button class="restock-submit" type="submit">Send confirmation email</button>
      </form>
      <p class="restock-message" data-restock-message role="status"></p>`;
    const form = modal.querySelector("form");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const request = ++requestNumber;
      const signedIn = account;
      const fields = Object.fromEntries(new FormData(form));
      const submit = form.querySelector(".restock-submit");
      const message = modal.querySelector("[data-restock-message]");
      submit.disabled = true;
      message.textContent = "Sending your confirmation email…";
      try {
        if (signedIn) {
          const { auth, user } = signedIn;
          fields.idToken = await user.getIdToken();
          if (!modal.open || request !== requestNumber) return;
          if (auth.currentUser?.uid !== user.uid) throw new Error("The active account changed");
        }
        const result = await submitRestock(fields);
        if (!modal.open || request !== requestNumber) return;
        message.textContent = `${result.title}. ${result.message}`;
        if (result.ok) {
          form.hidden = true;
          modal.querySelector(".restock-close").focus();
        }
      } catch {
        if (modal.open && request === requestNumber) {
          message.textContent = "We couldn’t submit your alert. Please try again.";
        }
      } finally {
        if (request === requestNumber) submit.disabled = false;
      }
    });
    modal.querySelector(".restock-close").addEventListener("click", () => modal.close());
    modal.addEventListener("close", () => openedBy?.focus());
    document.body.append(modal);
    return modal;
  }
})();
