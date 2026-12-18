// Run against a local production build with Playwright installed. Only mocked identities and offers.
const { chromium, webkit, devices } = require("playwright");
const assert = require("node:assert/strict");
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
assert(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
async function run(engine, options, label) {
  const browser = await engine.launch({ headless: true });
  try {
    const context = await browser.newContext({ ...options, serviceWorkers: "block" });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const failures = [];
    page.on("pageerror", (e) => failures.push(e.message));
    let calls = 0;
    let reads = 0;
    const uid = id(1);
    await page.routeWebSocket(/supabase/, (s) => s.close());
    await page.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (u.hostname.endsWith(".supabase.co")) {
        let rows = [];
        if (u.pathname.endsWith("/profiles"))
          rows = [
            {
              id: uid,
              full_name: "Example",
              avatar_url: null,
              company_name: "Fixture",
              region: "Namangan",
              city: "Chust",
              phone: null,
              agent_type: "Turagent",
              services: [],
              role: "agent",
              is_active: true,
              is_verified: true,
              registration_status: "active",
              created_at: "2026-10-01",
              updated_at: null,
            },
          ];
        if (u.pathname.endsWith("/requests")) {
          reads++;
          assert.equal(u.searchParams.get("created_by"), "eq." + uid);
          rows = [
            {
              id: id(2),
              created_by: uid,
              origin: "Чуст",
              destination: "Самарканд",
              category: "Transfer",
              travel_date: "2099-01-16",
              status: "open",
              created_at: "2098-12-10",
            },
          ];
        }
        if (u.pathname.endsWith("/offers"))
          rows = [
            { id: id(3), request_id: id(2), agent_id: id(4), price: 19600000, currency: "UZS", status: "pending" },
          ];
        return route.fulfill({ json: rows });
      }
      if (u.origin !== base) return route.abort();
      if (u.pathname === "/api/ai") {
        calls++;
        assert.equal(u.search, "?mode=director");
        assert.deepEqual(route.request().postDataJSON(), {
          paid: 53,
          freeSeats: 2,
          belowTarget: 0,
          cheaperOption: 0,
          nextHurts: 0,
        });
        return route.fulfill({ json: { source: "ai", advice: "confirm_capacity" } });
      }
      return route.continue();
    });
    const res = await page.goto(base + "/director");
    assert.match(res.headers()["x-robots-tag"], /noindex/);
    await page.waitForURL("**/login?next=*");
    const token =
      "e30." + Buffer.from(JSON.stringify({ sub: uid, exp: 4102444800 })).toString("base64url") + ".fixture";
    await page.evaluate(
      ({ uid, token }) => {
        localStorage.setItem(
          "my_agent_air_session",
          JSON.stringify({ user: { id: uid }, access_token: token, refresh_token: "fixture" }),
        );
        localStorage.setItem("my-agent-air:locale", "ru");
      },
      { uid, token },
    );
    await page.goto(base + "/director");
    const click = (name) => page.getByRole("button", { name, exact: true }).first().click();
    const visible = (text) => page.getByText(text, { exact: false }).first().waitFor({ state: "visible" });
    await visible("10 470 000");
    assert.equal(calls + reads, 0);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.DIRECTOR_PREVIEW) await page.screenshot({ path: process.env.DIRECTOR_PREVIEW + label + ".png" });
    await click("Получить оценку ИИ");
    await visible("Приоритет выбрал ИИ");
    await click("+3");
    await visible("9 290 000");
    await visible("906 000");
    await click("Минивэны");
    await visible("Самарканд → Чуст");
    await click("+ Новый тур");
    const dlg = page.locator("dialog");
    await click("Вставить пример");
    await dlg.locator("textarea").fill((await dlg.locator("textarea").inputValue()).replace("2027", "2099"));
    await click("Разобрать заявку");
    await visible("Автобус исключён");
    await dlg.locator("input[name=extraIn]").fill("3");
    await click("Рассчитать тур");
    await visible("Нужны тарифы");
    assert.equal(reads, 0);
    await click("Загрузить предложения");
    const select = page.locator("main select").last();
    await select.selectOption({ index: 1 });
    const add = page.getByRole("button", { name: "Учесть в смете" });
    assert(await add.isDisabled());
    await page.locator("main input[type=checkbox]").last().check();
    await add.click();
    await visible("Минивэны · RFQ");
    await click("Обзор");
    assert(await page.getByRole("button", { name: "+3", exact: true }).isDisabled());
    await click("Тексты");
    await visible("54 пасс. · 7 авто");
    await visible("57 пасс. · 8 авто");
    assert(!(await page.locator("main").innerText()).includes("19 600 000"));
    await page.locator("main").getByRole("button", { name: "UZ", exact: true }).click();
    await visible("Qamçiq");
    await click("Изменить");
    await dlg.locator("[name=pax]").fill("16");
    await click("Рассчитать тур");
    await click("Обзор");
    assert(await page.getByRole("button", { name: "+3", exact: true }).isEnabled());
    assert.equal(calls, 1);
    assert.deepEqual(failures, []);
    console.log("PASS", label);
  } finally {
    await browser.close();
  }
}
(async () => {
  await run(chromium, { viewport: { width: 1420, height: 950 } }, "desktop");
  await run(chromium, devices["Pixel 7"], "android");
  await run(webkit, devices["iPhone 13"], "ios");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
