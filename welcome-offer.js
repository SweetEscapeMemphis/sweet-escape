(() => {
  const offerEnabled = true;
  if (!offerEnabled || document.getElementById("welcome-offer")) return;
  const header = document.querySelector("header#top");
  if (!header) return;

  const key = "sweetEscape:welcome15:dismissedUntil";
  try {
    if (Number(localStorage.getItem(key)) > Date.now()) return;
  } catch { /* Storage can be disabled. The close button still works. */ }

  const scoops = `<span class="welcome-scoops" aria-hidden="true">
    <img src="/assets/scoops/responsive/mint-chip-300.webp" width="300" height="300" alt="">
    <img src="/assets/scoops/responsive/black-cherry-300.webp" width="300" height="300" alt="">
    <img src="/assets/scoops/responsive/cookie-dough-300.webp" width="300" height="300" alt="">
  </span>`;
  const bar = document.createElement("aside");
  bar.id = "welcome-offer";
  bar.setAttribute("aria-label", "Sweet Escape website welcome offer");
  bar.innerHTML = `
    ${scoops}
    <div class="welcome-copy">
      <strong>15% off your next visit</strong>
      <span>For new website accounts</span>
    </div>
    <button type="button" class="welcome-action" aria-haspopup="dialog" aria-controls="welcome-details">Get my pass</button>
    <button type="button" class="welcome-close" aria-label="Dismiss welcome offer">&times;</button>`;

  const dialog = document.createElement("dialog");
  dialog.id = "welcome-details";
  dialog.setAttribute("aria-labelledby", "welcome-title");
  dialog.setAttribute("aria-describedby", "welcome-join welcome-redeem");
  dialog.innerHTML = `
    <div class="welcome-body">
      <button type="button" class="welcome-close" aria-label="Close offer details" autofocus>&times;</button>
      ${scoops}
      <p class="welcome-name">Sweet Escape welcome pass</p>
      <h2 id="welcome-title">15% off your next visit</h2>
      <p id="welcome-join">Create your free website account with Google. Your 15% pass will appear in your account automatically.</p>
      <p id="welcome-redeem">On your next visit, show the pass to our team before you pay.</p>
      <a class="welcome-action" href="/account/#website-pass">Get my pass</a>
      <p class="welcome-terms">One use per new website account. Cannot be combined with other offers. Join Clover Rewards separately at the register with your phone number or email.</p>
    </div>`;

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
