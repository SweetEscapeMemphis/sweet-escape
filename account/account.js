import { getAccountAuth } from "./firebase-auth.js?v=1";

const signedOut = document.querySelector("#account-signed-out");
const profile = document.querySelector("#account-profile");
const nameRow = document.querySelector("#account-name-row");
const name = document.querySelector("#account-name");
const email = document.querySelector("#account-email");
const status = document.querySelector("#account-status");
const signInButton = document.querySelector("#account-sign-in");
const signOutButton = document.querySelector("#account-sign-out");

try {
  const { auth, firebaseAuth } = await getAccountAuth();
  const google = new firebaseAuth.GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" });
  let focusAfterChange = false;

  firebaseAuth.onAuthStateChanged(auth, (user) => {
    signedOut.hidden = Boolean(user);
    profile.hidden = !user;
    nameRow.hidden = !user?.displayName;
    name.textContent = user?.displayName ?? "";
    email.textContent = user?.email ?? "";
    status.textContent = "";
    if (focusAfterChange) {
      focusAfterChange = false;
      if (user) signOutButton.focus();
      else {
        status.textContent = "You’re signed out.";
        signInButton.focus();
      }
    }
  });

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
