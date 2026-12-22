const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { NextRequest } = require("next/server");
const { POST } = require("../app/api/ai/route.ts");

const originalFetch = global.fetch;
const key = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_AI_MODEL;
const metrics = { paid: 53, freeSeats: 2, belowTarget: 0, cheaperOption: 1, nextHurts: 0 };

afterEach(() => {
  global.fetch = originalFetch;
  for (const [name, value] of [
    ["OPENAI_API_KEY", key],
    ["OPENAI_AI_MODEL", model],
  ]) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function request(body = metrics, token = "Bearer mock-session", type = "application/json") {
  return new NextRequest("https://example.invalid/api/ai?mode=director", {
    method: "POST",
    headers: { "Content-Type": type, Authorization: token },
    body: JSON.stringify(body),
  });
}

function mock({ anonymous = false, active = true, registration = "active", quota = { allowed: true }, upstream } = {}) {
  process.env.OPENAI_API_KEY = "mock-key";
  process.env.OPENAI_AI_MODEL = "configured-model";
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: "mock-user", is_anonymous: anonymous });
    if (url.includes("/rest/v1/profiles?"))
      return Response.json([{ is_active: active, registration_status: registration }]);
    if (url.endsWith("/rpc/consume_ai_assistant_quota")) return Response.json(quota);
    if (upstream) return upstream();
    return Response.json({
      status: "completed",
      output: [{ content: [{ type: "output_text", text: '{"advice":"confirm_capacity"}' }] }],
    });
  };
  return calls;
}

test("only an active, verified actor may request a director check, even in fallback mode", async () => {
  const calls = mock();
  assert.equal((await POST(request(metrics, ""))).status, 401);
  assert.equal(calls.length, 0);
  assert.equal((await POST(request(metrics, "Basic token"))).status, 401);
  const anon = mock({ anonymous: true });
  assert.equal((await POST(request())).status, 401);
  assert.equal(anon.length, 1);
  for (const failure of [{ active: false }, { registration: "pending" }]) {
    const blocked = mock(failure);
    delete process.env.OPENAI_API_KEY;
    assert.equal((await POST(request())).status, 403);
    assert.equal(blocked.length, 2);
  }
});

test("director rejects unbounded, ambiguous and nonnumeric input before any upstream call", async () => {
  const calls = mock();
  for (const body of [
    null,
    [],
    {},
    { ...metrics, name: "no personal data" },
    { ...metrics, id: 3 },
    { ...metrics, paid: 0 },
    { ...metrics, paid: 123456789 },
    { ...metrics, freeSeats: -1 },
    { ...metrics, freeSeats: 1.5 },
    { ...metrics, paid: "53" },
    { ...metrics, cheaperOption: true },
    { ...metrics, nextHurts: undefined },
    { ...metrics, belowTarget: 2 },
    { ...metrics, note: "x".repeat(513) },
  ]) {
    assert.equal((await POST(request(body))).status, 400);
  }
  assert.equal((await POST(request(metrics, "Bearer test", "text/plain"))).status, 400);
  assert.equal(calls.length, 0);
});

test("director calls shared quota before ranking checks and sends bands only to the model", async () => {
  const calls = mock();
  const response = await POST(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { source: "ai", advice: "confirm_capacity" });
  assert.equal(calls.length, 4);
  assert.equal(new URL(calls[1].url).searchParams.get("id"), "eq.mock-user");
  assert.match(calls[2].url, /consume_ai_assistant_quota$/);
  assert.equal(calls[2].options.headers.Authorization, "Bearer mock-session");
  assert.equal(calls[3].url, "https://api.openai.com/v1/responses");
  assert.equal(calls[3].options.headers.Authorization, "Bearer mock-key");
  const payload = JSON.parse(calls[3].options.body);
  assert.equal(payload.model, "configured-model");
  assert.equal(payload.store, false);
  assert.equal(payload.text.format.strict, true);
  assert.deepEqual(payload.text.format.schema.properties.advice.enum, [
    "compare_offers",
    "confirm_capacity",
    "verify_terms",
  ]);
  assert.deepEqual(JSON.parse(payload.input[1].content), {
    group: "large",
    seats: "tight",
    belowTarget: false,
    cheaperOption: true,
    nextPassengerReducesProfit: false,
  });
  assert.doesNotMatch(calls[3].options.body, /mock-user|mock-session|53/);
});

test("no API key or only one possible check skips quota and paid requests", async () => {
  const calls = mock();
  delete process.env.OPENAI_API_KEY;
  assert.deepEqual(await (await POST(request())).json(), { source: "rules", advice: "compare_offers" });
  assert.equal(calls.length, 2);
  const single = mock();
  assert.deepEqual(await (await POST(request({ ...metrics, freeSeats: 4, cheaperOption: 0 }))).json(), {
    source: "rules",
    advice: "verify_terms",
  });
  assert.equal(single.length, 2);
});

test("AI quota limits, inactive accounts and unknown denials never call the provider", async () => {
  for (const [code, status] of [
    ["USER_LIMIT", 429],
    ["GLOBAL_LIMIT", 429],
    ["TOO_FAST", 429],
    ["ACCOUNT_INACTIVE", 403],
    ["AUTH_REQUIRED", 401],
    ["UNKNOWN", 200],
  ]) {
    const calls = mock({ quota: { allowed: false, code } });
    const response = await POST(request());
    assert.equal(response.status, status);
    if (status === 429) assert.deepEqual(await response.json(), { source: "rules", advice: "compare_offers", code });
    assert.equal(calls.length, 3);
  }
});

test("AI cannot introduce an unsupported check, an amount, an action or arbitrary text", async () => {
  for (const upstream of [
    () => {
      throw new Error("timeout");
    },
    () => new Response("", { status: 500 }),
    () => Response.json({ status: "incomplete", output_text: '{"advice":"verify_terms"}' }),
    () => Response.json({ status: "completed", output_text: "false" }),
    () => Response.json({ status: "completed", output_text: "invalid JSON" }),
    () => Response.json({ status: "completed", output_text: '{"advice":"check_next_van"}' }),
    () => Response.json({ status: "completed", output_text: '{"advice":"verify_terms","price":1}' }),
    () => Response.json({ status: "completed", output_text: '{"advice":"book"}' }),
    () => Response.json({ status: "completed", output: [{ content: [{ type: "refusal" }] }] }),
  ]) {
    const calls = mock({ upstream });
    assert.deepEqual(await (await POST(request({ ...metrics, belowTarget: 1 }))).json(), {
      source: "rules",
      advice: "review_margin",
    });
    assert.equal(calls.length, 4);
  }
});

test("director uses the same Luna policy for default and stale configuration", async () => {
  for (const configured of [undefined, "  ", " gpt-4.1-mini ", "gpt-4o-2024-11-20"]) {
    const calls = mock();
    if (configured === undefined) delete process.env.OPENAI_AI_MODEL;
    else process.env.OPENAI_AI_MODEL = configured;
    assert.deepEqual(await (await POST(request())).json(), {source:"ai",advice:"confirm_capacity"});
    const body = JSON.parse(calls.at(-1).options.body);
    assert.equal(body.model, "gpt-6-luna");
    assert.deepEqual(body.reasoning, {effort:"none"});
    assert.equal(body.max_output_tokens,256);
    assert.equal(body.store,false);
    assert.equal(body.text.format.strict,true);
  }
});

test("director falls back to rules for partial or conflicting recommendations", async () => {
  const part = {type:"output_text",text:'{"advice":"verify_terms"}'};
  for (const msg of [{status:"incomplete",content:[part]}, {content:[part,part]}]) {
    mock({upstream:()=>Response.json({status:"completed",output:[{type:"message",role:"assistant",...msg}]})});
    assert.deepEqual(await (await POST(request({...metrics,belowTarget:1}))).json(),
      {source:"rules",advice:"review_margin"});
  }
});
