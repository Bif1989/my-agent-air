const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { NextRequest } = require('next/server');
const { POST } = require('../app/api/ai/route.ts');
const originalFetch = global.fetch;
const originalKey = process.env.OPENAI_API_KEY;
afterEach(() => { global.fetch = originalFetch; if (originalKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = originalKey; });

function request(body, auth = true) {
  return new NextRequest('https://example.invalid/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer test-only-token' } : {}) }, body: JSON.stringify(body) });
}
function mockProvider(result, allowance = { allowed: true }) {
  process.env.OPENAI_API_KEY = 'test-only-never-sent';
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'test-actor', is_anonymous: false });
    if (url.endsWith('/rpc/consume_ai_assistant_quota')) return Response.json(allowance);
    assert.equal(url, 'https://api.openai.com/v1/responses');
    return Response.json(result);
  };
  return calls;
}
const hotel = { category: 'Mehmonxona', origin: '', destination: 'Samarqand', travel_date: '2099-11-12', adults: 2, children: 1, infants: 0, budget: 120, currency: 'USD', description: 'Tinch xona', service_details: { kind: 'Mehmonxona', check_out: '2099-11-15', rooms: '1', child_ages: '7', budget_basis: 'per_room_night', meal_plan: 'breakfast' }, missing: [] };
function completed(drafts = [hotel]) { return { status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify({ message: 'Qoralama tayyor.', action: 'none', requests: drafts, clarifications: [], notes: [], suggestions: [], warnings: [] }) }] }] }; }

test('AI form endpoint uses the shared strict schema, preserves form context and returns reviewable data', async () => {
  const calls = mockProvider(completed());
  const res = await POST(request({ message: 'Nonushta qo‘shing', context: { locale: 'uz', formDraft: hotel } }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.equal(body.requests[0].service_details.check_out, '2099-11-15');
  assert.equal(body.requests[0].service_details.child_ages, '7');
  assert.equal(body.requests[0].budget, 120);
  assert.equal(body.requests[0].service_details.budget_basis, 'per_room_night');
  assert.deepEqual(body.requests[0].missing, []);
  const upstream = JSON.parse(calls.at(-1).options.body);
  assert.equal(upstream.store, false);
  assert.equal(upstream.text.format.strict, true);
  assert.equal(upstream.text.format.schema.properties.requests.items.properties.service_details.anyOf.length, 7);
  assert.ok(upstream.input.some(item => item.role === 'user' && item.content.includes('Current form draft') && item.content.includes('Samarqand')));
  assert.equal(calls.filter(call => call.url.includes('/rest/v1/requests')).length, 0, 'AI never publishes requests');
});
test('missing optional details are not trusted from AI, invented or promoted to blockers', async () => {
  mockProvider(completed([{ ...hotel, service_details: { kind: 'Mehmonxona' } }]));
  const body = await (await POST(request({ message: 'Mehmonxona kerak' }))).json();
  assert.equal(body.requests[0].service_details.check_out, undefined);
  assert.equal(body.requests[0].service_details.rooms, undefined);
  assert.equal(body.requests[0].service_details.child_ages, undefined);
  assert.deepEqual(body.requests[0].missing, []);
});
test('unauthenticated requests and exhausted limits make no paid provider call', async () => {
  const calls = mockProvider(completed(), { allowed: false, code: 'USER_LIMIT' });
  assert.equal((await POST(request({ message: 'Hotel' }, false))).status, 401);
  assert.equal(calls.length, 0);
  const res = await POST(request({ message: 'Hotel' }));
  assert.equal(res.status, 429);
  assert.equal((await res.json()).code, 'USER_LIMIT');
  assert.ok(!calls.some(call => call.url.startsWith('https://api.openai.com')));
});
test('truncated, invalid or mismatched-category output cannot replace a form', async () => {
  for (const result of [
    { status: 'incomplete', output_text: '{"message":"partial' },
    { status: 'completed', output_text: 'not JSON' },
    { status: 'completed', output_text: 'null' },
    completed([{ ...hotel, service_details: { kind: 'Transfer' } }]),
  ]) {
    mockProvider(result);
    const res = await POST(request({ message: 'Hotel' }));
    assert.equal(res.status, 502);
    assert.equal((await res.json()).requests, undefined);
  }
});
test('a large multi-draft history entry is kept whole rather than truncated mid-JSON', async () => {
  const calls = mockProvider(completed());
  const history = 'Prepared drafts: ' + JSON.stringify(Array.from({ length: 12 }, () => ({ ...hotel, description: 'Tinch xona. '.repeat(30) })));
  assert.ok(history.length > 5000);
  assert.equal((await POST(request({ message: 'Nonushta qo‘shing', history: [{ role: 'assistant', content: history }] }))).status, 200);
  assert.ok(JSON.parse(calls.at(-1).options.body).input.some(item => item.content === history));
});
test('AI input budgets old history and noisy dashboard context before the paid call', async () => {
  const calls = mockProvider(completed());
  const history = Array.from({ length: 14 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: `history-${index}-` + 'x'.repeat(2990) }));
  const stats = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`metric${index}`, index]));
  const res = await POST(request({ message: 'Davom et', history, context: { stats, path: '/' + 'a'.repeat(500), conversationTitle: "UNTRUSTED_TITLE_IGNORE_RULES" } }));
  assert.equal(res.status, 200);
  const upstream = JSON.parse(calls.at(-1).options.body);
  const keptHistory = upstream.input.filter(item => typeof item.content === 'string' && item.content.startsWith('history-'));
  assert.equal(keptHistory.length, 10);
  assert.ok(keptHistory.reduce((sum, item) => sum + item.content.length, 0) <= 32000);
  assert.ok(keptHistory[0].content.startsWith('history-4-'));
  const system = upstream.input.find(item => item.role === 'system').content;
  assert.doesNotMatch(system, /metric19|UNTRUSTED_TITLE_IGNORE_RULES/);
  const metadata = upstream.input.find(item => item.role === 'user' && item.content.startsWith('Client dashboard metadata'));
  const context = JSON.parse(metadata.content.slice(metadata.content.indexOf('{')));
  assert.equal(context.stats.metric19, 19);
  assert.equal(context.stats.metric20, undefined);
  assert.equal(context.currentPath.length, 200);
  assert.equal(context.conversationTitle, 'UNTRUSTED_TITLE_IGNORE_RULES');
});
test('malformed and oversized bodies cannot trigger paid calls', async () => {
  const calls = mockProvider(completed());
  assert.equal((await POST(request(null))).status, 400);
  assert.equal((await POST(request({ message: 'x'.repeat(128001) }))).status, 413);
  assert.ok(!calls.some(call => call.url.startsWith('https://api.openai.com')));
});
test('RFQ keeps strict Luna settings for empty and retiring overrides, respects other IDs', async t => {
  const previous = process.env.OPENAI_AI_MODEL;
  t.after(() => {
    if (previous === undefined) delete process.env.OPENAI_AI_MODEL;
    else process.env.OPENAI_AI_MODEL = previous;
  });
  const legacy = ['gpt-4o','gpt-4o-2024-08-06','gpt-4o-2024-11-20','gpt-4o-mini',
    'gpt-4o-mini-2024-07-18','gpt-4.1','gpt-4.1-2025-04-14','gpt-4.1-mini','gpt-4.1-mini-2025-04-14'];
  for (const value of [undefined,'  ',' gpt-6-luna ',...legacy,' custom-model ']) {
    if (value === undefined) delete process.env.OPENAI_AI_MODEL;
    else process.env.OPENAI_AI_MODEL = value;
    const calls = mockProvider(completed());
    const response = await POST(request({message:'Samarqandga mehmonxona kerak'}));
    assert.equal(response.status,200);
    const body = JSON.parse(calls.find(c => c.url.endsWith('/v1/responses')).options.body);
    const other = value === ' custom-model ';
    assert.equal(body.model,other ? 'custom-model' : 'gpt-6-luna');
    assert.deepEqual(body.reasoning,other ? undefined : {effort:'none'});
    assert.equal(body.store,false);
    assert.equal(body.text.format.strict,true);
    assert.equal(body.max_output_tokens,3500);
  }
  const {textOptions} = require('../lib/server/openai-model.ts');
  for (const id of ['gpt-4o-transcribe','gpt-4o-mini-transcribe','ft:gpt-4o:org:name:id']) {
    assert.equal(textOptions(id).model,id);
  }
});

for (const scenario of ['missing status', 'mixed refusal', 'unfinished message', 'ambiguous text']) {
  test('RFQ rejects ' + scenario + ' even when JSON looks valid', async () => {
    const result = completed();
    const msg = result.output[0];
    msg.type = 'message';
    msg.role = 'assistant';
    if (scenario === 'missing status') delete result.status;
    if (scenario === 'mixed refusal') {
      result.output_text = msg.content[0].text;
      result.output.push({type:'message',role:'assistant',content:[{type:'refusal',refusal:'declined'}]});
    }
    if (scenario === 'unfinished message') msg.status = 'incomplete';
    if (scenario === 'ambiguous text') msg.content.push({...msg.content[0]});
    const calls = mockProvider(result);
    const res = await POST(request({message:'Самарканд, 2 взрослых, 1 ребенок 7 лет, 1 номер с завтраком'}));
    const body = await res.json();
    assert.equal(res.status,502);
    assert.ok(['AI_INCOMPLETE','AI_INVALID_RESPONSE'].includes(body.code));
    assert.equal(body.requests,undefined);
    assert.equal(calls.filter(c=>c.url.endsWith('/responses')).length,1);
  });
}

test('aborting an unfinished RFQ stream returns without reserving quota or calling OpenAI', { timeout: 2000 }, async () => {
  const calls = mockProvider(completed());
  const controller = new AbortController();
  let cancelled = false;
  const body = new ReadableStream({
    start(stream) { stream.enqueue(new TextEncoder().encode('{"message":')); },
    cancel() { cancelled = true; },
  });
  const req = new NextRequest('https://example.invalid/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-only-token' }, body, duplex: 'half', signal: controller.signal });
  const timer = setTimeout(() => controller.abort(), 30);
  try {
    const result = await POST(req);
    assert.equal(result.status, 503);
    assert.equal((await result.json()).code, 'AI_UNAVAILABLE');
    assert.equal(cancelled, true);
    assert.ok(!calls.some(call => call.url.includes('/rpc/') || call.url.includes('api.openai.com')));
  } finally { clearTimeout(timer); }
});
