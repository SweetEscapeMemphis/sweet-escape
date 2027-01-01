const endpoint = "https://script.google.com/macros/s/AKfycbwSH6UEUQxFBa7kMwggkbOvr8__1GPCgTjbQ1T6U_xlxETjz6y2VoqVmW5h1sXTBSyKuA/exec";
const valid = code => typeof code === "string" && /^[0-9A-F]{10}$/.test(code);
const pretty = code => code.slice(0, 5) + " " + code.slice(5);
const time = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short",
});

async function requestPass(user, action, code = "") {
  if (!endpoint) throw Error("Service unavailable");
  const idToken = await user.getIdToken();
  const response = await fetch(endpoint, {
    method: "POST", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
    body: new URLSearchParams({ action, code, idToken }), signal: AbortSignal.timeout(22000),
  });
  if (!response.ok) throw Error("Request failed");
  return response.json();
}

export function setupPass(request = requestPass) {
  const el = id => document.getElementById(id);
  const panel = el("website-pass");
  const title = el("pass-title");
  const message = el("pass-message");
  const ticket = el("pass-ticket");
  const code = el("pass-code");
  const staff = el("pass-staff");
  const entry = el("pass-entry");
  const check = el("pass-check");
  const redeem = el("pass-redeem");
  const retry = el("pass-retry");
  let user;
  let view = 0;
  let verified = "";
  let cashier = false;

  const typed = () => entry.value.toUpperCase().replace(/[ -]/g, "");
  function invalidate() {
    verified = "";
    redeem.hidden = true;
    panel.dataset.result = "";
    message.textContent = "";
  }

  async function show(current) {
    const version = ++view;
    user = current;
    cashier = false;
    panel.hidden = current === undefined;
    staff.hidden = ticket.hidden = retry.hidden = true;
    check.disabled = entry.disabled = false;
    entry.value = code.textContent = "";
    invalidate();
    title.textContent = "15% off your next visit";
    if (!current) {
      message.textContent = "New here? Sign up with Google and your one-use pass will appear here automatically. Show it in store before you pay.";
      return;
    }
    title.textContent = "Website pass";
    message.textContent = "Checking your account…";
    try {
      const data = await request(current, "mine");
      if (version !== view) return;
      if (data.state === "ready" && valid(data.code)) {
        title.textContent = "15% off your next visit";
        code.textContent = pretty(data.code);
        ticket.hidden = false;
        message.textContent = "Your website pass is ready.";
      } else if (data.state === "staff") {
        cashier = true;
        staff.hidden = false;
        title.textContent = "Check a website pass";
        message.textContent = "Enter the code from the customer’s account before taking payment.";
      } else if (data.state === "used" && Number.isSafeInteger(data.used)) {
        panel.dataset.result = "used";
        message.textContent = "Your 15% pass was used on " + time.format(data.used) + ".";
      } else if (data.state === "ineligible") {
        message.textContent = "The 15% pass is for new website accounts. Your account was created before this offer began.";
      } else if (data.state === "paused") {
        message.textContent = "New website passes are currently paused.";
      } else {
        message.textContent = data.state === "signin" ? "Please sign out and sign back in with Google to check your pass." : "We couldn’t load your pass. Please try again.";
        retry.hidden = false;
      }
    } catch {
      if (version !== view) return;
      message.textContent = "We couldn’t load your pass. Please try again.";
      retry.hidden = false;
    }
  }

  async function verify(action) {
    if (!cashier || entry.disabled) return;
    const value = typed();
    const consuming = action === "redeem";
    const canRedeem = verified === value;
    invalidate();
    if (!valid(value) || (consuming && !canRedeem)) {
      message.textContent = "Check the ten characters on the customer’s pass and try again.";
      return;
    }
    const version = ++view;
    entry.disabled = check.disabled = true;
    message.textContent = consuming ? "Redeeming… Wait for confirmation." : "Checking pass…";
    try {
      const result = await request(user, action, value);
      if (version !== view || value !== typed()) return;
      if (!consuming && result.state === "ready" && Number.isSafeInteger(result.issued)) {
        verified = value;
        redeem.hidden = false;
        message.textContent = "Valid pass " + pretty(value) + " · Signed up " + time.format(result.issued) +
          ". Confirm this is their next visit and no other offer is being used. Tap Redeem once before applying the discount.";
      } else if (consuming && result.state === "redeemed" && Number.isSafeInteger(result.used)) {
        panel.dataset.result = "redeemed";
        message.textContent = "Redeemed " + pretty(value) + " · " + time.format(result.used) +
          ". In Clover, apply Website Pass 15% once to this order. Check the total before payment.";
        entry.value = "";
      } else if (result.state === "used" && Number.isSafeInteger(result.used)) {
        panel.dataset.result = "used";
        message.textContent = "Already used on " + time.format(result.used) + ". Do not apply another discount.";
      } else if (result.state === "invalid") {
        message.textContent = "Pass not found. Check the code. Do not discount this order.";
      } else if (["forbidden", "signin"].includes(result.state)) {
        cashier = false;
        staff.hidden = true;
        message.textContent = "Sign in again with the store account to check passes.";
      } else throw Error("No confirmation");
    } catch {
      if (version === view) message.textContent = consuming
        ? "Redemption unconfirmed. Check the pass again and review this order with the manager before applying any discount."
        : "Couldn’t verify this pass. Check again before applying a discount.";
    } finally {
      if (version === view) check.disabled = entry.disabled = false;
    }
  }

  retry.addEventListener("click", () => void show(user));
  entry.addEventListener("input", invalidate);
  staff.addEventListener("submit", event => {
    event.preventDefault();
    void verify("check");
  });
  redeem.addEventListener("click", () => void verify("redeem"));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && user && !cashier && !ticket.hidden) void show(user);
  });
  return show;
}
