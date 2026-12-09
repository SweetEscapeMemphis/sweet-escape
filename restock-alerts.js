import { getAccountAuth } from "./account/firebase-auth.js?v=1";
import { submitRestock } from "./restock-client.js?v=1";

(function () {
  document.documentElement.classList.add("restock-enabled");
  let dialog;
  let openedBy;
  let account;
  let requestNumber = 0;
  const buttonSelector = "button[data-restock-item]";
  const authConnection = getAccountAuth();
  let currentAccount = null;
  let activeItems = new Set();
  let snapshot = 0;

  authConnection.then(({ auth, firebaseAuth }) => {
    firebaseAuth.onAuthStateChanged(auth, (user) => {
      currentAccount = user?.emailVerified && user.email ? { auth, user, stopping: new Set() } : null;
      snapshot++;
      activeItems.clear();
      renderButtons();
      void refreshAlertButtons();
    });
  }).catch(() => {
    // Guests can request alerts even when Google sign-in is unavailable.
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refreshAlertButtons();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void refreshAlertButtons();
  });

  // The stock and flavor pages add and replace their cards after loading.
  new MutationObserver((changes) => {
    if (!currentAccount) return;
    for (const change of changes) {
      for (const node of change.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(buttonSelector)) renderButton(node);
        for (const button of node.querySelectorAll(buttonSelector)) renderButton(button);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener("click", (event) => {
    const button = event.target.closest(buttonSelector);
    if (!button) return;
    if (currentAccount && activeItems.has(button.dataset.restockItem)) {
      void stopAlert(button, currentAccount);
      return;
    }
    const feedback = button.nextElementSibling;
    if (feedback?.matches(".restock-feedback")) feedback.remove();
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

  function renderButton(button) {
    const { restockItem: item, restockName: name } = button.dataset;
    const stopping = currentAccount?.stopping.has(item) ?? false;
    const active = activeItems.has(item);
    const text = stopping ? "Stopping…" : active ? "Stop notifications" : "Notify me";
    const label = stopping ? `Stopping notifications for ${name}` :
      active ? `Stop notifications for ${name}` : `Notify me when ${name} is in stock`;
    if (button.textContent !== text) button.textContent = text;
    button.setAttribute("aria-label", label);
    button.disabled = stopping;
  }

  function renderButtons() {
    for (const button of document.querySelectorAll(buttonSelector)) renderButton(button);
  }

  async function refreshAlertButtons() {
    const signedIn = currentAccount;
    if (!signedIn) return;
    const request = ++snapshot;
    try {
      const idToken = await signedIn.user.getIdToken();
      if (currentAccount !== signedIn || request !== snapshot) return;
      const result = await submitRestock({ action: "account-active-alerts", idToken });
      if (currentAccount !== signedIn || request !== snapshot || !result.ok || !Array.isArray(result.items)) return;
      activeItems = new Set(result.items);
      renderButtons();
    } catch {
      // Keep the last known state until the account or alert list can be refreshed.
    }
  }

  function setAlertActive(item, active) {
    if (active) activeItems.add(item);
    else activeItems.delete(item);
    renderButtons();
    void refreshAlertButtons();
  }

  async function stopAlert(button, signedIn) {
    const { restockItem: item, restockName: name } = button.dataset;
    if (signedIn.stopping.has(item)) return;
    const returnFocus = document.activeElement === button;
    signedIn.stopping.add(item);
    renderButtons();

    let feedback = button.nextElementSibling;
    if (!feedback?.matches(".restock-feedback")) {
      feedback = document.createElement("span");
      feedback.className = "restock-feedback";
      feedback.setAttribute("role", "status");
      button.after(feedback);
    }
    feedback.textContent = "";
    try {
      const idToken = await signedIn.user.getIdToken();
      if (currentAccount !== signedIn || signedIn.auth.currentUser?.uid !== signedIn.user.uid) return;
      const result = await submitRestock({ action: "account-cancel", item, idToken });
      if (currentAccount !== signedIn) return;
      if (!result.ok) {
        feedback.textContent = result.signIn
          ? "Sign in again to stop this notification."
          : "Couldn’t stop this notification. Try again.";
        return;
      }
      setAlertActive(item, false);
      feedback.textContent = `Notifications stopped for ${name}.`;
    } catch {
      if (currentAccount === signedIn) feedback.textContent = "Couldn’t stop this notification. Try again.";
    } finally {
      signedIn.stopping.delete(item);
      if (currentAccount === signedIn) {
        renderButtons();
        if (returnFocus && document.activeElement === document.body) button.focus();
      }
    }
  }

  async function checkAccount(request) {
    try {
      const { auth } = await authConnection;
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
      <p>Confirm your email to get an alert each time this item goes out of stock and comes back. You can stop alerts anytime.</p>
      <form method="post">
        <input type="hidden" name="action" value="signup">
        <input type="hidden" name="item">
        <input type="hidden" name="recurring" value="1">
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
        if (result.ok && signedIn && currentAccount?.user === signedIn.user) {
          setAlertActive(fields.item, true);
        }
        if (!modal.open || request !== requestNumber) return;
        message.textContent = `${result.title}. ${result.message}`;
        if (result.ok) {
          form.hidden = true;
          modal.querySelector(".restock-close").focus();
          try {
            if (typeof window.gtag === "function") {
              window.gtag("event", "restock_alert_requested", {
                item_id: fields.item,
                page_path: window.location.pathname,
                transport_type: "beacon",
              });
            }
          } catch {
            // An analytics failure cannot change an accepted signup.
          }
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
