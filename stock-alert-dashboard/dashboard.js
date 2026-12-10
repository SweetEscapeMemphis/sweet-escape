import { getAccountAuth } from "../account/firebase-auth.js?v=1";
import { submitRestock } from "../restock-client.js?v=2";

const access = document.querySelector("#access");
const accessStatus = document.querySelector("#access-status");
const accessActions = document.querySelector("#access-actions");
const report = document.querySelector("#report");
const signIn = document.querySelector("#sign-in");
const signOut = document.querySelector("#sign-out");
const retry = document.querySelector("#retry");
const refresh = document.querySelector("#refresh");
const refreshStatus = document.querySelector("#refresh-status");
const freshness = document.querySelector("#freshness");
const search = document.querySelector("#search");
const flavor = document.querySelector("#flavor");
const status = document.querySelector("#status");
const table = document.querySelector("#table");
const rows = document.querySelector("#rows");
const resultCount = document.querySelector("#result-count");
const empty = document.querySelector("#empty");
const counts = {
  active: document.querySelector("#active-count"),
  pending: document.querySelector("#pending-count"),
  canceled: document.querySelector("#canceled-count"),
};
const statusLabels = { active: "Active", pending: "Pending", canceled: "Canceled", expired: "Expired", sent: "One-time alert sent" };
const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });
const timeFormat = new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: "America/Chicago" });
let requests = [];

function renderRows() {
  const query = search.value.trim().toLowerCase();
  const filtered = requests.filter((request) => (
    (!flavor.value || request.flavor === flavor.value) &&
    (!status.value || request.status === status.value) &&
    [request.customer, request.email, request.flavor].some((value) => value.toLowerCase().includes(query))
  ));
  const elements = filtered.map((request) => {
    const row = document.createElement("tr");
    const customer = row.insertCell();
    const name = document.createElement("span");
    name.className = "customer-name";
    name.textContent = request.customer || request.email;
    customer.append(name);
    if (request.customer) {
      const email = document.createElement("span");
      email.className = "email";
      email.textContent = request.email;
      customer.append(email);
    }
    row.insertCell().textContent = request.flavor;
    const chip = document.createElement("span");
    chip.className = `status ${request.status}`;
    chip.textContent = statusLabels[request.status];
    row.insertCell().append(chip);
    const date = document.createElement("time");
    date.className = "date";
    const requested = new Date(request.requestedAt);
    date.dateTime = requested.toISOString();
    date.textContent = dateFormat.format(requested);
    row.insertCell().append(date);
    return row;
  });
  rows.replaceChildren(...elements);
  table.hidden = !elements.length;
  empty.hidden = Boolean(elements.length);
  empty.textContent = requests.length ? "No requests match these filters." : "New stock alert requests from signed-in customers will appear here.";
  const count = `Showing ${elements.length} of ${requests.length} requests`;
  if (resultCount.textContent !== count) resultCount.textContent = count;
}

function renderReport(nextRequests) {
  requests = nextRequests;
  const selected = flavor.value;
  const flavors = [...new Set(requests.map((request) => request.flavor))].sort();
  if (flavors.length !== flavor.options.length - 1 || flavors.some((name, index) => name !== flavor.options[index + 1].value)) {
    flavor.replaceChildren(new Option("All flavors", ""), ...flavors.map((name) => new Option(name, name)));
    flavor.value = flavors.includes(selected) ? selected : "";
  }
  for (const [key, total] of Object.entries(counts)) {
    total.textContent = requests.filter((request) => request.status === key).length;
  }
  renderRows();
  freshness.textContent = `Last checked at ${timeFormat.format(new Date())} Central · Refreshes every 30 seconds`;
}

function closeReport(message, { showLogin = true, canRetry = false } = {}) {
  requests = [];
  rows.replaceChildren();
  flavor.replaceChildren(new Option("All flavors", ""));
  search.value = "";
  status.value = "";
  report.hidden = true;
  refreshStatus.hidden = true;
  access.hidden = false;
  accessStatus.textContent = message;
  accessActions.hidden = !showLogin && !canRetry;
  signIn.hidden = !showLogin;
  retry.hidden = !canRetry;
}

search.addEventListener("input", renderRows);
flavor.addEventListener("change", renderRows);
status.addEventListener("change", renderRows);

try {
  const { auth, firebaseAuth } = await getAccountAuth();
  const google = new firebaseAuth.GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" });
  let session;

  async function loadReport(current, manual = false) {
    if (!current?.user || current.pending) return;
    const stillCurrent = () => session === current && auth.currentUser === current.user;
    current.pending = true;
    refresh.disabled = retry.disabled = true;
    if (manual && current.allowed) {
      refreshStatus.hidden = false;
      refreshStatus.textContent = "Checking for updates…";
    }
    try {
      const idToken = await current.user.getIdToken();
      if (!stillCurrent()) return;
      const result = await submitRestock({ action: "owner-alert-requests", idToken }, { signal: AbortSignal.timeout(20000) });
      if (!stillCurrent()) return;
      if (result.forbidden || result.signIn) {
        current.allowed = false;
        closeReport(result.forbidden ? "Sign in with the Sweet Escape store account to see customer requests." : "Your session expired. Sign in with the Sweet Escape store account.");
        return;
      }
      if (!result.ok || !Array.isArray(result.requests)) throw new Error("Alert report unavailable");
      renderReport(result.requests);
      current.allowed = true;
      access.hidden = true;
      report.hidden = false;
      refreshStatus.hidden = !manual;
      if (manual) refreshStatus.textContent = "Dashboard updated.";
    } catch {
      if (!stillCurrent()) return;
      if (current.allowed) {
        refreshStatus.textContent = "Couldn’t refresh. The last loaded requests are still shown.";
        refreshStatus.hidden = false;
      } else {
        closeReport("Couldn’t load the dashboard. Try again in a moment.", { canRetry: true });
      }
    } finally {
      if (stillCurrent()) {
        current.pending = false;
        refresh.disabled = retry.disabled = false;
      }
    }
  }

  firebaseAuth.onAuthStateChanged(auth, (user) => {
    session = { user, allowed: false, pending: false };
    signOut.hidden = !user;
    closeReport(user ? "Checking store access…" : "Sign in with the Sweet Escape store account to see customer requests.", { showLogin: !user });
    if (user) void loadReport(session);
  });

  signIn.addEventListener("click", async () => {
    const previous = session;
    signIn.disabled = true;
    accessStatus.textContent = "Opening Google sign-in…";
    try {
      await firebaseAuth.signInWithPopup(auth, google);
      if (session === previous) void loadReport(session);
    } catch (error) {
      accessStatus.textContent = error.code === "auth/popup-blocked"
        ? "Allow pop-ups for this site and try again."
        : "Google sign-in couldn’t finish. Try again.";
    } finally {
      signIn.disabled = false;
    }
  });

  signOut.addEventListener("click", async () => {
    const previous = session;
    session = null;
    closeReport("Signing out…", { showLogin: false });
    try {
      await firebaseAuth.signOut(auth);
    } catch {
      session = previous;
      if (auth.currentUser === previous?.user) void loadReport(previous);
    }
  });

  refresh.addEventListener("click", () => void loadReport(session, true));
  retry.addEventListener("click", () => void loadReport(session));
  function refreshWhileVisible() {
    if (!document.hidden && session?.allowed) void loadReport(session);
  }
  window.setInterval(refreshWhileVisible, 30000);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) refreshWhileVisible();
  });
  document.addEventListener("visibilitychange", refreshWhileVisible);
} catch {
  closeReport("Sign-in couldn’t load. Refresh this page to try again.", { showLogin: false });
}
