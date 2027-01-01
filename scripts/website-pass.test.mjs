import assert from "node:assert/strict";
import test from "node:test";
import { setupPass } from "../account/website-pass.js";

function setup(request) {
  const fields = {};
  const get = id => fields[id] ??= {
    hidden: false, dataset: {}, value: "", textContent: "", handlers: {},
    addEventListener(name, callback) { this.handlers[name] = callback; },
    emit(event) { this.handlers[event]({ preventDefault() {} }); },
  };
  global.document = { getElementById: get, addEventListener() {} };
  return { get, show: setupPass(request) };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test("sign-in issues a pass and sign-out removes it, including a late result", async () => {
  let finish;
  const { get, show } = setup(() => new Promise(resolve => { finish = resolve; }));
  const loading = show({ uid: "one" });
  assert.equal(get("pass-ticket").hidden, true);
  finish({ state: "ready", code: "A2334B9979" });
  await loading;
  assert.equal(get("pass-code").textContent, "A2334 B9979");
  assert.equal(get("pass-staff").hidden, true);
  const late = show({ uid: "one" });
  await show(null);
  finish({ state: "ready", code: "A2334B9979" });
  await late;
  assert.equal(get("pass-ticket").hidden, true);
  assert.equal(get("pass-code").textContent, "");
});

test("only a checked and unchanged code can be consumed, and never twice by double click", async () => {
  const calls = [];
  const { get, show } = setup(async (_, action, code) => {
    calls.push([action, code]);
    if (action === "mine") return { state: "staff" };
    if (action === "check") return { state: "ready", issued: Date.now() };
    return { state: "redeemed", used: Date.now() };
  });
  await show({ uid: "store" });
  const input = get("pass-entry"), form = get("pass-staff"), button = get("pass-redeem");
  input.value = "a1234 c5678";
  form.emit("submit");
  await tick();
  assert.equal(button.hidden, false);
  input.value = "B1234-C5678";
  input.emit("input");
  assert.equal(button.hidden, true);
  button.emit("click");
  assert.equal(calls.length, 2);
  form.emit("submit");
  await tick();
  button.emit("click");
  button.emit("click");
  await tick();
  assert.deepEqual(calls.slice(1), [["check", "A1234C5678"], ["check", "B1234C5678"], ["redeem", "B1234C5678"]]);
  assert.match(get("pass-message").textContent, /apply Website Pass 15%/);
  assert.equal(input.value, "");
});

test("a spent code, unrecognized reply or service outage cannot show an active discount", async () => {
  for (const result of [{ state: "used", used: Date.now() }, { state: "ineligible" },
    { state: "ready", code: "<badcode>" }, { state: "signin" }, null]) {
    const { get, show } = setup(async () => result);
    await show({ uid: "one" });
    assert.equal(get("pass-ticket").hidden, true);
    assert.equal(get("pass-redeem").hidden, true);
    assert.equal(get("pass-code").textContent, "");
  }
});

test("a lost redemption response requires a new check", async () => {
  const { get, show } = setup(async (_, action) => {
    if (action === "mine") return { state: "staff" };
    if (action === "check") return { state: "ready", issued: Date.now() };
    throw Error("Lost connection");
  });
  await show({ uid: "store" });
  get("pass-entry").value = "12345ABCDE";
  get("pass-staff").emit("submit");
  await tick();
  get("pass-redeem").emit("click");
  await tick();
  assert.equal(get("pass-redeem").hidden, true);
  assert.match(get("pass-message").textContent, /unconfirmed/);
  assert.equal(get("pass-check").disabled, false);
});
