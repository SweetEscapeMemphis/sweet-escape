import { rewardsLinkingEnabled } from "./rewards-config.js?v=1";

const errors = {
  "google-sign-in": "Sign in with Google to manage your rewards account.",
  "recent-google-sign-in": "Verify your Google sign-in to continue.",
  "invalid-phone": "Enter a valid US mobile number.",
  "invalid-code": "Enter the six-digit code from your text message.",
  "incorrect-code": "That code didn’t match. Check the text message and try again.",
  "code-expired": "That code has expired. Request a new code.",
  "try-later": "Too many attempts. Wait before requesting another code.",
  "verification-restarted": "This verification session changed. Request a new code.",
  "verification-in-progress": "Verification is already in progress. Try again in a moment.",
  "customer-match-unavailable": "We couldn’t connect a rewards account to that number. Check the number you use at the register or ask our team to help you enroll or resolve an existing account.",
  "linking-unavailable": "Rewards account linking is temporarily unavailable.",
  "clover-unavailable": "Clover couldn’t respond. Try linking again in a moment.",
  "verification-unavailable": "The verification service couldn’t respond. Try again in a moment.",
  "auth/captcha-check-failed": "The security check expired. Try again.",
  "auth/invalid-phone-number": "Enter a valid US mobile number.",
  "auth/too-many-requests": "Too many attempts. Wait before requesting another code.",
  "auth/quota-exceeded": "Text verification is temporarily unavailable. Try again later.",
  "auth/network-request-failed": "Check your connection and try again.",
  "auth/popup-blocked": "Allow pop-ups for this site and try again.",
  "auth/popup-closed-by-user": "Google verification was closed. Try again when you’re ready.",
  "auth/user-mismatch": "Choose the same Google account you’re using for Sweet Escape.",
};

function formatPhone(value) {
  if (!/^\+?[\d ().-]*$/.test(value)) return value;
  const digits = value.replace(/\D/g, "");
  if (value.startsWith("+") && !digits.startsWith("1")) return value;
  const national = (digits.length === 11 || value.startsWith("+1")) && digits.startsWith("1") ? digits.slice(1) : digits;
  if (national.length > 10 || national.length <= 3) return national || value;
  return `(${national.slice(0, 3)}) ${national.slice(3, 6)}${national.length > 6 ? `-${national.slice(6)}` : ""}`;
}

function phoneNumber(value) {
  const digits = formatPhone(value.trim()).replace(/\D/g, "");
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) && /^\+?[\d ().-]+$/.test(value.trim()) &&
    (!value.trim().startsWith("+") || /^\+1[\d ().-]+$/.test(value.trim())) ? `+1${digits}` : null;
}

async function rewardsRequest(projectId, user, action, fields = {}) {
  const token = await user.getIdToken();
  const response = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/cloverRewardsAccount`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ data: { action, ...fields } }),
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(65_000),
  });
  const payload = await response.json().catch(() => null);
  if (response.ok && payload?.result) return payload.result;
  throw Object.assign(new Error("Rewards request failed"), {
    code: payload?.error?.details?.reason ?? "linking-unavailable",
    retryAfter: payload?.error?.details?.retryAfterSeconds,
  });
}

export function setupRewards({ auth, firebaseAuth, google, request = rewardsRequest, enabled = rewardsLinkingEnabled }) {
  const form = document.querySelector("#rewards-phone-form");
  const codeForm = document.querySelector("#rewards-code-form");
  const phoneInput = document.querySelector("#rewards-phone");
  const codeInput = document.querySelector("#rewards-code");
  const send = document.querySelector("#rewards-send");
  const verify = document.querySelector("#rewards-verify");
  const resend = document.querySelector("#rewards-resend");
  const abandon = document.querySelector("#rewards-abandon");
  const reauth = document.querySelector("#rewards-reauth");
  const retry = document.querySelector("#rewards-retry");
  const change = document.querySelector("#rewards-change");
  const unlink = document.querySelector("#rewards-unlink");
  const connected = document.querySelector("#rewards-connected");
  const details = document.querySelector("#rewards-connection-details");
  const intro = document.querySelector("#rewards-intro");
  const status = document.querySelector("#rewards-status");
  const captcha = document.querySelector("#rewards-recaptcha");

  let user;
  let version = 0;
  let link = null;
  let available = false;
  let challenge;
  let editing = false;
  let pending = false;
  let verifier;
  let nextSmsAt = 0;
  let timer;
  let retryAfterGoogle;
  let canRetryStatus = false;

  function clearCaptcha() {
    verifier?.clear();
    verifier = null;
    captcha.replaceChildren();
  }

  function render() {
    const connectedAccount = Boolean(link?.linked);
    connected.hidden = !connectedAccount || editing;
    intro.hidden = !available || (connectedAccount && !editing);
    form.hidden = !available || !editing || Boolean(challenge);
    codeForm.hidden = !available || !challenge;
    abandon.hidden = !available || !editing || (!challenge && !connectedAccount && !verifier);
    reauth.hidden = !retryAfterGoogle;
    retry.hidden = !canRetryStatus;
    const maskedPhone = connectedAccount ? `(***) ***-${link.phoneLast4}` : "";
    const connectedDate = connectedAccount ? new Date(link.linkedAt).toLocaleDateString(undefined, { dateStyle: "medium" }) : "";
    details.textContent = connectedAccount ? `${maskedPhone} · Connected ${connectedDate}` : "";
    const remaining = Math.max(0, Math.ceil((nextSmsAt - Date.now()) / 1000));
    for (const control of [phoneInput, codeInput, verify, reauth, retry, change, unlink]) control.disabled = pending;
    abandon.disabled = pending && !verifier;
    send.disabled = pending || remaining > 0;
    resend.disabled = pending || remaining > 0;
    send.textContent = remaining && !challenge ? `Send code in ${remaining}s` : connectedAccount ? "Send verification code" : "Link Rewards Account";
    resend.textContent = remaining ? `Resend in ${remaining}s` : "Resend code";
    clearTimeout(timer);
    if (remaining) timer = setTimeout(render, remaining > 60 ? 1000 : 250);
  }

  async function run(task, friendlyError) {
    if (!user || pending) return;
    const session = version;
    const activeUser = user;
    const current = () => session === version && auth.currentUser === activeUser;
    const call = (action, fields) => request(auth.app.options.projectId, activeUser, action, fields);
    pending = true;
    retryAfterGoogle = null;
    render();
    try {
      await task({ call, current });
    } catch (error) {
      if (!current()) return;
      if (Number.isFinite(error.retryAfter)) nextSmsAt = Math.max(nextSmsAt, Date.now() + error.retryAfter * 1000);
      if (error.code === "recent-google-sign-in") retryAfterGoogle = () => run(task, friendlyError);
      if (["code-expired", "verification-restarted", "clover-unavailable", "customer-match-unavailable"].includes(error.code)) {
        challenge = null;
        codeInput.value = "";
      }
      status.textContent = errors[error.code] ?? friendlyError;
    } finally {
      if (current()) {
        pending = false;
        render();
      }
    }
  }

  function load() {
    if (!enabled) {
      status.textContent = "Online rewards account linking is currently unavailable.";
      return;
    }
    void run(async ({ call, current }) => {
      status.textContent = "Checking your rewards account…";
      canRetryStatus = true;
      const result = await call("status");
      if (!current()) return;
      canRetryStatus = false;
      link = result;
      available = result.linkingAvailable === true;
      editing = available && !result.linked;
      status.textContent = available ? "" : "Online rewards account linking is currently unavailable.";
    }, "Your rewards account couldn’t load. Please try again.");
  }

  function sendCode(phone) {
    if (!phone) {
      status.textContent = errors["invalid-phone"];
      phoneInput.focus();
      return;
    }
    void run(async ({ call, current }) => {
      if (nextSmsAt > Date.now()) return;
      if (challenge) challenge = null;
      codeInput.value = "";
      render();
      const request = await call("begin", { phone });
      if (!current()) return;
      nextSmsAt = Date.now() + request.retryAfterSeconds * 1000;
      status.textContent = "Complete the security check to receive your verification code.";
      clearCaptcha();
      const activeVerifier = new firebaseAuth.RecaptchaVerifier(auth, captcha, { size: "normal" });
      verifier = activeVerifier;
      render();
      let sessionInfo;
      try {
        sessionInfo = await new firebaseAuth.PhoneAuthProvider(auth).verifyPhoneNumber(phone, activeVerifier);
      } finally {
        if (verifier === activeVerifier) clearCaptcha();
      }
      if (!current()) return;
      challenge = { challenge: request.challenge, sessionInfo, phone };
      status.textContent = "We sent you a six-digit verification code.";
      render();
      requestAnimationFrame(() => {
        if (current() && challenge) codeInput.focus();
      });
    }, "We couldn’t send a code. Try again in a moment.");
  }

  phoneInput.addEventListener("input", () => {
    const position = phoneInput.selectionStart ?? phoneInput.value.length;
    const digitsAfterCursor = phoneInput.value.slice(position).replace(/\D/g, "").length;
    phoneInput.value = formatPhone(phoneInput.value);
    let cursor = phoneInput.value.length;
    for (let remaining = digitsAfterCursor; remaining && cursor > 0;) {
      if (/\d/.test(phoneInput.value[--cursor])) remaining--;
    }
    phoneInput.setSelectionRange(cursor, cursor);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    sendCode(phoneNumber(phoneInput.value));
  });
  resend.addEventListener("click", () => sendCode(challenge?.phone));
  codeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!challenge || !/^\d{6}$/.test(codeInput.value)) {
      status.textContent = errors["invalid-code"];
      return;
    }
    const { challenge: id, sessionInfo } = challenge;
    const code = codeInput.value;
    void run(async ({ call, current }) => {
      status.textContent = "Verifying your code and checking Clover…";
      const result = await call("finish", { challenge: id, sessionInfo, code });
      if (!current()) return;
      link = result;
      challenge = null;
      editing = false;
      phoneInput.value = "";
      codeInput.value = "";
      status.textContent = "Your rewards account is connected.";
      render();
      requestAnimationFrame(() => { if (current()) change.focus(); });
    }, "We couldn’t link your rewards account. Try again.");
  });
  change.addEventListener("click", () => {
    if (!window.confirm("Change the phone number connected to Sweet Escape Rewards? Your current connection stays in place until you verify and link a different number.")) return;
    editing = true;
    status.textContent = "";
    render();
    phoneInput.focus();
  });
  unlink.addEventListener("click", () => {
    if (!window.confirm("Unlink Clover Rewards from this website account? Your rewards and purchase history stay in Clover.")) return;
    void run(async ({ call, current }) => {
      const result = await call("unlink");
      if (!current()) return;
      link = result;
      editing = available;
      status.textContent = "Your rewards account was unlinked from this website.";
      render();
      if (available) requestAnimationFrame(() => { if (current()) phoneInput.focus(); });
    }, "We couldn’t unlink your rewards account. Try again.");
  });
  abandon.addEventListener("click", () => {
    version++;
    pending = false;
    clearCaptcha();
    challenge = null;
    retryAfterGoogle = null;
    editing = !link?.linked;
    phoneInput.value = "";
    codeInput.value = "";
    status.textContent = "";
    render();
    (editing ? phoneInput : change).focus();
  });
  retry.addEventListener("click", load);
  reauth.addEventListener("click", async () => {
    const resume = retryAfterGoogle;
    let verified = false;
    await run(async ({ current }) => {
      try {
        await firebaseAuth.reauthenticateWithPopup(user, google);
      } catch (error) {
        if (current()) retryAfterGoogle = resume;
        throw error;
      }
      verified = current();
    }, "We couldn’t verify your Google sign-in. Try again.");
    if (verified && resume) resume();
  });
  return (nextUser) => {
    user = nextUser;
    version++;
    link = null;
    challenge = null;
    available = editing = pending = canRetryStatus = false;
    phoneInput.value = "";
    codeInput.value = "";
    status.textContent = "";
    nextSmsAt = 0;
    retryAfterGoogle = null;
    clearCaptcha();
    render();
    if (user) load();
  };
}
