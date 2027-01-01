import { getAccountAuth } from "./firebase-auth.js?v=1";
import { setupPass } from "./website-pass.js?v=1";
import { setupRewards } from "./rewards.js?v=2";
import { submitRestock } from "../restock-client.js?v=1";

const signedOut = document.querySelector("#account-signed-out");
const profile = document.querySelector("#account-profile");
const nameRow = document.querySelector("#account-name-row");
const name = document.querySelector("#account-name");
const email = document.querySelector("#account-email");
const status = document.querySelector("#account-status");
const signInButton = document.querySelector("#account-sign-in");
const signOutButton = document.querySelector("#account-sign-out");

const alertStatus = document.querySelector("#account-alerts-status");
const alertList = document.querySelector("#account-alerts-list");
const alertRetry = document.querySelector("#account-alerts-retry");
const alertCatalog = document.querySelector("#account-alerts-catalog");
const emptyAlerts = "You don’t have any stock alerts yet.";
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const alertLabels = {
  sent: "Email sent",
  waiting: "Waiting for stock",
  pending: "Confirm by email",
};
let alertLoad = 0;

async function showAlerts(user) {
  const load = ++alertLoad;
  alertList.replaceChildren();
  alertList.hidden = true;
  alertRetry.hidden = true;
  alertStatus.textContent = user ? "Loading your stock alerts…" : "";
  if (!user) return;

  try {
    const idToken = await user.getIdToken();
    const result = await submitRestock({ action: "account-history", idToken });
    if (load !== alertLoad) return;
    if (!result.ok || !Array.isArray(result.alerts)) {
      throw new Error("Stock alert history unavailable");
    }

    for (const alert of result.alerts) {
      const entry = document.createElement("li");
      const link = document.createElement("a");
      link.href = `/${alert.item}/`;
      link.textContent = alert.name;
      const summary = document.createElement("div");
      summary.className = "account-alert-summary";
      const details = document.createElement("span");
      const when = document.createElement("time");
      const date = new Date(alert.date);
      when.dateTime = date.toISOString();
      when.textContent = dateFormat.format(date);
      const label = alert.status === "waiting" && alert.recurring ? "Recurring alert on" : alertLabels[alert.status];
      details.append(`${label} · `, when);
      summary.append(link, details);
      entry.append(summary);
      if (alert.status === "pending" || alert.status === "waiting") {
        const stop = document.createElement("button");
        stop.type = "button";
        stop.className = "home-button secondary account-alert-stop";
        stop.textContent = "Stop notifications";
        stop.setAttribute("aria-label", `Stop notifications for ${alert.name}`);
        stop.addEventListener("click", () => void stopAlert(user, load, alert, entry, stop));
        entry.append(stop);
      }
      alertList.append(entry);
    }

    alertList.hidden = !result.alerts.length;
    alertStatus.textContent = result.alerts.length ? "" : emptyAlerts;
  } catch {
    if (load !== alertLoad) return;
    alertList.replaceChildren();
    alertStatus.textContent = "Your stock alerts couldn’t load. Please try again.";
    alertRetry.hidden = false;
  }
}

async function stopAlert(user, load, alert, entry, button) {
  if (button.disabled || load !== alertLoad) return;
  const returnFocus = document.activeElement === button;
  button.disabled = true;
  button.textContent = "Stopping…";
  alertStatus.textContent = "";

  try {
    const idToken = await user.getIdToken();
    if (load !== alertLoad) return;
    const result = await submitRestock({ action: "account-cancel", item: alert.item, idToken });
    if (load !== alertLoad) return;
    if (!result.ok) {
      if (result.signIn) {
        alertStatus.textContent = "Sign in again to stop this notification.";
        return;
      }
      throw new Error("Stock alert cancellation unavailable");
    }

    const neighbor = entry.nextElementSibling ?? entry.previousElementSibling;
    const nextFocus = neighbor?.querySelector("a") ?? alertCatalog;
    entry.remove();
    alertList.hidden = alertList.childElementCount === 0;
    const confirmation = `Notifications stopped for ${alert.name}.`;
    alertStatus.textContent = alertList.hidden ? `${confirmation} ${emptyAlerts}` : confirmation;
    if (returnFocus && document.activeElement === document.body) nextFocus.focus();
  } catch {
    if (load === alertLoad) {
      alertStatus.textContent = `Couldn’t stop notifications for ${alert.name}. Try again.`;
    }
  } finally {
    button.disabled = false;
    button.textContent = "Stop notifications";
    if (returnFocus && button.isConnected && document.activeElement === document.body) button.focus();
  }
}

try {
  const { auth, firebaseAuth } = await getAccountAuth();
  const google = new firebaseAuth.GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" });
  const showPass = setupPass();
  const showRewards = setupRewards({ auth, firebaseAuth, google });
  let focusAfterChange = false;
  let accountView = 0;

  firebaseAuth.onAuthStateChanged(auth, async (signedInUser) => {
    const account = ++accountView;
    showPass(undefined);
    let user = null;
    try {
      if (signedInUser && (await signedInUser.getIdTokenResult()).signInProvider === "google.com") {
        user = signedInUser;
      }
    } catch {
      // An unavailable or expired session is rendered as signed out.
    }
    if (account !== accountView) return;
    signedOut.hidden = Boolean(user);
    profile.hidden = !user;
    nameRow.hidden = !user?.displayName;
    name.textContent = user?.displayName ?? "";
    email.textContent = user?.email ?? "";
    status.textContent = "";
    showPass(user);
    void showAlerts(user);
    showRewards(user);
    if (focusAfterChange) {
      focusAfterChange = false;
      if (user) document.getElementById("website-pass").focus();
      else {
        status.textContent = "You’re signed out.";
        signInButton.focus();
      }
    }
  });

  alertRetry.addEventListener("click", () => void showAlerts(auth.currentUser));

  signInButton.addEventListener("click", async () => {
    signInButton.disabled = true;
    focusAfterChange = true;
    status.textContent = "Opening Google sign-in…";
    try {
      await firebaseAuth.signInWithPopup(auth, google);
    } catch (error) {
      focusAfterChange = false;
      status.textContent = {
        "auth/popup-closed-by-user": "Sign-in was closed. You can try again whenever you’re ready.",
        "auth/popup-blocked": "Allow pop-ups for this site and try signing in again.",
        "auth/network-request-failed": "Check your internet connection and try again.",
      }[error.code] ?? "Google sign-in couldn’t finish. Try again in a moment.";
    } finally {
      signInButton.disabled = false;
    }
  });

  signOutButton.addEventListener("click", async () => {
    signOutButton.disabled = true;
    focusAfterChange = true;
    try {
      await firebaseAuth.signOut(auth);
    } catch {
      focusAfterChange = false;
      status.textContent = "Sign-out couldn’t finish. Please try again.";
    } finally {
      signOutButton.disabled = false;
    }
  });
} catch {
  status.textContent = "Sign-in is temporarily unavailable. Refresh this page to try again.";
}
