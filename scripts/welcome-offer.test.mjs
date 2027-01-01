import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const source = read("welcome-offer.js");

test("menu and visit pages include one welcome bar, with no banner on account or checkout", () => {
  for (const page of ["index", "stock", "about", "flavors", "gelato", "specialties", "yogurt",
                      "milkshakes", "ice-cream-cakes", "visit", "rewards"]) {
    const html = read(page + ".html");
    assert.equal(html.match(/src="\/welcome-offer\.js/g)?.length, 1, page);
    assert.equal(html.match(/href="\/welcome-offer\.css/g)?.length, 1, page);
    assert.match(html, /<header [^>]*id="top"/);
  }
  for (const page of ["account/index", "stock-manager", "build-a-sundae"]) {
    assert.doesNotMatch(read(page + ".html"), /welcome-offer/);
  }
});

function preview({ enabled = true, url = "", storage } = {}) {
  const script = source.replace(/const offerEnabled = (true|false);/, "const offerEnabled = " + enabled + ";")
    .replace(/const enrollmentUrl = ".*";/, "const enrollmentUrl = " + JSON.stringify(url) + ";");
  const link = {};
  const handlers = {};
  const stub = {
    setAttribute() {}, remove() {}, append() {}, addEventListener() {},
    querySelector: selector => selector === "a" ? link : {
      addEventListener(event, fn) { handlers[selector] = fn; },
    },
  };
  const result = { link, handlers };
  const header = { before(bar) { result.bar = bar; }, querySelector() {}, offsetHeight: 90 };
  const document = {
    getElementById: () => null,
    querySelector: () => header,
    createElement: () => ({ ...stub, offsetHeight: 52 }),
    documentElement: { style: { setProperty() {}, removeProperty() {} } },
    body: { append(dialog) { result.dialog = dialog; } },
  };
  runInNewContext(script, {
    URL, document, localStorage: storage,
    getComputedStyle: () => ({ position: "sticky" }),
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  return result;
}

test("a disabled or previously dismissed offer stays hidden", () => {
  assert.equal(preview({ enabled: false }).bar, undefined);
  let until;
  const storage = { getItem: () => until, setItem: (_, value) => { until = value; } };
  preview({ storage }).handlers[".welcome-close"]();
  assert.ok(Number(until) > Date.now());
  assert.equal(preview({ storage }).bar, undefined);
  until = String(Date.now() - 1);
  assert.ok(preview({ storage }).bar);
});

test("in-store guidance works with storage blocked and directs customers to Clover after payment", () => {
  const { bar, dialog } = preview();
  assert.match(bar.innerHTML, /15% off your next visit/);
  assert.match(dialog.innerHTML, /After you pay.*phone number or email/);
  assert.match(dialog.innerHTML, /before you pay/);
  assert.match(dialog.innerHTML, /href="\/visit.html#directions"/);
  assert.doesNotMatch(dialog.innerHTML, /<form|<input/);
});

test("only a configured Clover link enables the online action", () => {
  for (const url of ["", "bad", "https://customers.clover.com/start/", "http://customers.clover.com/signup",
                     "https://customers.clover.com.example.org/", "javascript:void(0)"]) {
    assert.equal(preview({ url }).link.href, undefined);
  }
  const url = "https://customers.clover.com/start/?merchantUuid=fixture&perkUuid=fixture";
  assert.equal(preview({ url }).link.href, url);
});
