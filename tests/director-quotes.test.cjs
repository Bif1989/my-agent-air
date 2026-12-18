const { test } = require("node:test");
const assert = require("node:assert/strict");
const auth = require("../lib/supabase-auth.ts");
const { loadDirectorQuotes } = require("../lib/director-quotes.ts");

const id = (n) => String(n).padStart(8, "0") + "-0000-4000-8000-000000000001";
const owner = id(1);
const request = {
  id: id(2),
  created_by: owner,
  category: "Transfer",
  status: "open",
  origin: "Chust",
  destination: "Samarqand",
  travel_date: "2099-01-01",
  created_at: "2026-11-01",
};
const offer = {
  request_id: request.id,
  agent_id: id(3),
  id: id(4),
  price: 1000000,
  currency: "UZS",
  status: "pending",
};
const invite = {
  id: id(5),
  supplier_id: id(6),
  created_by: owner,
  request_id: request.id,
  status: "responded",
  response: { available: true, price: 100.25, currency: "USD", comment: "Налоги и сборы: уточнить" },
};

function simulate(t, fixtures) {
  const calls = [];
  t.mock.method(auth, "getStoredSession", () => ({ user: { id: owner } }));
  t.mock.method(auth, "authenticatedSupabaseFetch", async (path, init) => {
    assert.equal(init?.method || "GET", "GET");
    const [table, query] = path.split("?");
    const params = new URLSearchParams(query);
    calls.push({ table, params });
    assert.doesNotMatch(params.get("select"), /description|profile|recipient|token|service_details/);
    const result = fixtures[table];
    if (result instanceof Error) throw result;
    return Response.json(result || []);
  });
  return calls;
}

test("director limits both sources to the buyer’s RFQs and returns totals without notes, addresses or contacts", async (t) => {
  const calls = simulate(t, {
    requests: [
      request,
      { ...request, id: id(7), category: "Gid", destination: "private@example.invalid" },
      { ...request, id: id(8), created_by: id(9) },
      { ...request, id: id(10), status: "cancelled" },
      { ...request, id: id(11), travel_date: "2000-01-01" },
      { ...request, id: id(12), category: "Tur paket" },
    ],
    offers: [
      offer,
      ...[8, 10, 11, 12].map((i) => ({ ...offer, request_id: id(i) })),
      { ...offer, id: id(13), request_id: id(7), status: "accepted", comment: "private" },
      { ...offer, id: id(14), agent_id: owner },
      { ...offer, status: "withdrawn" },
      { ...offer, status: "rejected" },
      { ...offer, price: null },
      { ...offer, currency: undefined },
    ],
    supplier_invites: [
      { ...invite, recipient: "private" },
      { ...invite, supplier_id: id(15), created_by: id(9) },
    ],
  });
  const { quotes, partial } = await loadDirectorQuotes();
  assert.equal(partial, false);
  assert.deepEqual(
    calls.map((c) => c.table),
    ["requests", "offers", "supplier_invites"],
  );
  assert.equal(calls[0].params.get("created_by"), "eq." + owner);
  for (const c of calls.slice(1)) assert.equal(c.params.get("request_id"), "in.(" + request.id + "," + id(7) + ")");
  assert.equal(calls[2].params.get("created_by"), "eq." + owner);
  assert.deepEqual(
    quotes.map((q) => [q.source, q.service, q.status, q.currency, q.price, q.unit, q.tax]),
    [
      ["agent", "transport", "pending", "UZS", 1000000, "offer_total", "unknown"],
      ["agent", "guide", "accepted", "UZS", 1000000, "offer_total", "unknown"],
      ["supplier", "transport", "responded", "USD", 100.25, "offer_total", "specified"],
    ],
  );
  assert.equal(quotes[0].destination, "Samarqand");
  assert.equal(quotes[1].destination, null);
  assert.doesNotMatch(JSON.stringify(quotes), /private|уточнить|comment|recipient|token/);
});

test("newer unavailable reply suppresses older price; supplier missing a currency is not assumed to quote UZS", async (t) => {
  simulate(t, {
    requests: [request],
    supplier_invites: [
      { ...invite, response: { ...invite.response, available: false } },
      invite,
      { ...invite, supplier_id: id(8), response: { available: true, price: 100 } },
      { ...invite, supplier_id: id(9), status: "expired" },
    ],
  });
  assert.deepEqual(await loadDirectorQuotes(), { quotes: [], partial: false });
});

test("no eligible requests means no offer or supplier reads", async (t) => {
  const calls = simulate(t, { requests: [{ ...request, created_by: id(3) }] });
  assert.deepEqual(await loadDirectorQuotes(), { quotes: [], partial: false });
  assert.equal(calls.length, 1);
});

test("partial source failure is visible; switched or missing account receives nothing", async (t) => {
  const calls = simulate(t, { requests: [request], offers: [offer], supplier_invites: Error("down") });
  const result = await loadDirectorQuotes();
  assert.equal(result.partial, true);
  assert.equal(result.quotes.length, 1);
  auth.getStoredSession.mock.mockImplementation(() => ({ user: { id: calls.length > 4 ? id(4) : owner } }));
  await assert.rejects(loadDirectorQuotes, /AUTH_SESSION_CHANGED/);
  auth.getStoredSession.mock.mockImplementation(() => null);
  await assert.rejects(loadDirectorQuotes, /AUTH_SESSION_MISSING/);
});
