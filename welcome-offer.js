(() => {
  // Enable only after testing the one-time Welcome Bonus on this store's Clover.
  const offerEnabled = false;
  // Optional public Clover enrollment URL. Blank means join at the register.
  const enrollmentUrl = "";
  if (!offerEnabled || document.getElementById("welcome-offer")) return;
  const header = document.querySelector("header#top");
  if (!header) return;

  const key = "sweetEscape:welcome15:dismissedUntil";
  try {
    if (Number(localStorage.getItem(key)) > Date.now()) return;
  } catch { /* Storage can be disabled. The close button still works. */ }

  function cloverLink(value) {
    if (!value) return null;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !["customers.clover.com", "www.clover.com"].includes(url.hostname) ||
        (["/", "/start", "/start/"].includes(url.pathname) && !url.search)) return null;
    return url;
  }

  const signup = cloverLink(enrollmentUrl);
  const scoops = `<span class="welcome-scoops" aria-hidden="true">
    <img src="/assets/scoops/responsive/mint-chip-300.webp" width="300" height="300" alt="">
    <img src="/assets/scoops/responsive/black-cherry-300.webp" width="300" height="300" alt="">
    <img src="/assets/scoops/responsive/cookie-dough-300.webp" width="300" height="300" alt="">
  </span>`;
  const bar = document.createElement("aside");
  bar.id = "welcome-offer";
  bar.setAttribute("aria-label", "Sweet Escape Rewards welcome offer");
  bar.innerHTML = `
    ${scoops}
    <div class="welcome-copy">
      <strong>15% off your next visit</strong>
      <span>For new Rewards members</span>
    </div>
    <button type="button" class="welcome-action" aria-haspopup="dialog" aria-controls="welcome-details">${signup ? "Join free" : "How to join"}</button>
    <button type="button" class="welcome-close" aria-label="Dismiss welcome offer">&times;</button>`;

  const dialog = document.createElement("dialog");
  dialog.id = "welcome-details";
  dialog.setAttribute("aria-labelledby", "welcome-title");
  dialog.setAttribute("aria-describedby", "welcome-join welcome-redeem");
  dialog.innerHTML = `
    <div class="welcome-body">
      <button type="button" class="welcome-close" aria-label="Close offer details" autofocus>&times;</button>
      ${scoops}
      <p class="welcome-name">Sweet Escape Rewards</p>
      <h2 id="welcome-title">15% off your next visit</h2>
      <p id="welcome-join">${signup
        ? "Join free through Clover with your phone number or email. You can also sign up at the register after you pay."
        : "After you pay, sign up for free on the Clover screen with your phone number or email."}</p>
      <p id="welcome-redeem">On your next visit, check in with the same number or email before you pay. We’ll apply your discount.</p>
      <a class="welcome-action" href="/visit.html#directions">Plan your visit</a>
      <p class="welcome-terms">One welcome offer per new member. No points needed.</p>
    </div>`;
  if (signup) {
    const link = dialog.querySelector("a");
    link.href = signup.href;
    link.textContent = "Join with Clover";
    link.referrerPolicy = "no-referrer";
  }

  const trigger = bar.querySelector(".welcome-action");
  trigger.addEventListener("click", () => dialog.showModal());
  dialog.querySelector("button").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target.closest("a")) dialog.close();
  });

  // Leave the mobile action bar and the scrolling sundae animation unobstructed.
  const root = document.documentElement;
  function measure() {
    const height = bar.offsetHeight;
    const navHeight = getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
    root.style.setProperty("--welcome-height", height + "px");
    root.style.setProperty("--welcome-offset", height + navHeight + "px");
  }
  const observer = new ResizeObserver(measure);
  function dismiss() {
    try { localStorage.setItem(key, String(Date.now() + 14 * 86400000)); } catch { /* Optional. */ }
    observer.disconnect();
    root.style.removeProperty("--welcome-height");
    root.style.removeProperty("--welcome-offset");
    bar.remove();
    dialog.remove();
    header.querySelector("a")?.focus({ preventScroll: true });
  }
  bar.querySelector(".welcome-close").addEventListener("click", dismiss);
  bar.addEventListener("keydown", event => {
    if (event.key === "Escape") dismiss();
  });

  header.before(bar);
  document.body.append(dialog);
  measure();
  observer.observe(bar);
  observer.observe(header);
})();
