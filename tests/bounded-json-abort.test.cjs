const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readBoundedJson } = require("../lib/server/bounded-json.ts");

function streamRequest(signal) {
  let controller;
  let cancelled = false;
  const body = new ReadableStream({
    start(value) { controller = value; },
    cancel() { cancelled = true; },
  });
  const request = new Request("https://example.invalid/director", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body, duplex: "half", signal,
  });
  return { request, controller, cancelled: () => cancelled };
}

test("bounded JSON stops waiting for a stalled request at the supplied deadline", async () => {
  const stop = new AbortController();
  const { request, controller, cancelled } = streamRequest();
  const reading = readBoundedJson(request, 512, stop.signal);
  stop.abort();
  let timer;
  const result = await Promise.race([reading, new Promise(resolve => { timer = setTimeout(() => resolve("still waiting"), 100); })]);
  clearTimeout(timer);
  if (!cancelled()) controller.close();
  assert.equal(result, null);
  assert.equal(cancelled(), true);
});

test("bounded JSON stops at the byte cap without waiting for an unread clone branch", async () => {
  const request = new Request("https://example.invalid/director", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "x".repeat(1000) }),
  });
  const clone = request.clone();
  let timer;
  const result = await Promise.race([readBoundedJson(clone, 512), new Promise(resolve => { timer = setTimeout(() => resolve("still waiting"), 100); })]);
  clearTimeout(timer);
  await request.text();
  assert.equal(result, null);
});

test("bounded JSON retains valid object and rejects malformed input", async () => {
  const request = body => new Request("https://example.invalid/director", {
    method: "POST", headers: { "Content-Type": "application/json" }, body,
  });
  assert.deepEqual(await readBoundedJson(request('{"paid":8}'), 512), { paid: 8 });
  assert.equal(await readBoundedJson(request("["), 512), null);
  assert.equal(await readBoundedJson(request("[]"), 512), null);
});
