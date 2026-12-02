import { submitRestock } from "/restock-client.js?v=1";

const parameters = new URLSearchParams(location.hash.slice(1));
const token = parameters.get("token");
const action = parameters.get("action");
const title = document.querySelector("#stock-alert-title");
const message = document.querySelector("#stock-alert-message");
const submit = document.querySelector("#stock-alert-submit");
const menu = document.querySelector("#stock-alert-menu");

if (token && /^[\w-]{43}\.[a-f0-9-]{72}$/.test(token) && ["confirm", "cancel"].includes(action)) {
  const confirming = action === "confirm";
  submit.textContent = confirming ? "Confirm my alert" : "Cancel my alert";
  title.textContent = confirming ? "Confirm your stock alert" : "Cancel your stock alert";
  message.textContent = "Select the button below to finish.";
  submit.hidden = false;
  submit.addEventListener("click", async () => {
    submit.disabled = true;
    message.textContent = "Updating your alert…";
    try {
      const result = await submitRestock({ action, token });
      title.textContent = result.title;
      message.textContent = result.message;
      if (result.item && /^(scoops|yogurt|gelato|specialties)\/[a-z0-9-]+$/.test(result.item)) {
        menu.href = `/${result.item}/`;
        menu.textContent = "Back to the item";
      }
      submit.hidden = true;
      history.replaceState(null, "", location.pathname);
      menu.focus();
    } catch {
      message.textContent = "We couldn’t update your alert right now. Try again in a moment.";
      submit.disabled = false;
    }
  });
}
