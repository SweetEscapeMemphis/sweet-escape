import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("../analytics.js", import.meta.url), "utf8");
const origin = "https://www.sweetescapememphis.com";

function load(pathname, dataset) {
  const events = [];
  const listeners = [];
  const window = { location: new URL(pathname, origin), gtag: (...args) => events.push(args) };
  const document = { addEventListener(name, handler) { listeners.push(handler); }, querySelector(selector) {
    if (selector === "[data-item-status]") return dataset && { dataset };
    return true;
  } };
  const context = vm.createContext({ window, document, URL, navigator: { globalPrivacyControl: true } });
  vm.runInContext(source, context);
  vm.runInContext(source, context);
  assert.equal(listeners.length, 1);
  return { events, click(href, event) {
    const link = { href: new URL(href, origin).href, textContent: "Test action", dataset: { analyticsEvent: event } };
    listeners[0]({ target: { closest: () => link } });
  } };
}

test("primary customer actions each send one event and preserve existing event names", () => {
  const { events, click } = load("/");
  click("/stock.html");
  click("/milkshakes.html");
  click("tel:+19017185812");
  click("https://www.google.com/maps/dir/?api=1&destination_place_id=ChIJBRpy6fudf4gRADWgBnrQIoU&origin=private");
  click("https://www.google.com/maps/search/?api=1&query_place_id=ChIJBRpy6fudf4gRADWgBnrQIoU");
  click("https://www.google.com/maps/contrib/public-profile/reviews");
  click("https://www.google.com/maps/search/?query=shop", "google_reviews_click");
  click("https://order.online/business/sweet-escape-25354478");
  click("https://www.instagram.com/sweet_escape901/");
  click("/account/?secret=private");
  assert.deepEqual(events.map((event) => event[1]), [
    "menu_view", "menu_view", "phone_click", "directions_click", "business_profile_click", "google_reviews_click",
    "google_reviews_click", "order_online_click", "social_click",
  ]);
  assert.equal(events[2][2].link_url, "tel:+19017185812");
  assert.equal(events[3][2].link_url, "https://www.google.com/maps/dir/?api=1&destination_place_id=ChIJBRpy6fudf4gRADWgBnrQIoU");
});

test("the official review invitation is distinct from browsing existing reviews", () => {
  const { events, click } = load("/visit.html");
  click("https://g.page/r/CQA1oAZ60CKFEBM/review");
  click("https://www.google.com/maps/contrib/public-profile/reviews");
  assert.deepEqual(events.map(([, name, { review_action }]) => [name, review_action]), [
    ["google_reviews_click", "write"],
    ["google_reviews_click", "read"],
  ]);
});

test("only catalog product pages send an item view and exclude URL query data", () => {
  const [{ 2: parameters }] = load("/scoops/chocolate/?email=private", { group: "scoops", itemId: "chocolate" }).events;
  assert.equal(parameters.item_id, "chocolate");
  assert.equal(parameters.item_category, "scoops");
  assert.equal(parameters.page_path, "/scoops/chocolate/");
  assert.equal(parameters.page_location, `${origin}/scoops/chocolate/`);
  assert.equal(load("/scoops/missing/").events.length, 0);
  const { events, click } = load("/stock.html");
  click("/stock.html");
  click("/stock.html#top");
  assert.equal(events.length, 0);
});


test("explicit link events do not forward tokens or change the destination host", () => {
  const { events, click } = load("/");
  click("https://www.google.com/maps/dir/?api=1&destination_place_id=private");
  click("https://order.online//other.example/route?token=private", "order_online_click");
  assert.equal(events[0][2].link_url, "https://www.google.com/maps/dir/");
  assert.equal(events[1][2].link_url, "https://order.online//other.example/route");
});
