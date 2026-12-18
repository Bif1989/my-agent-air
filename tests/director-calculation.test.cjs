const test = require("node:test");
const assert = require("node:assert/strict");
const {
  auto,
  calculate,
  canApply,
  emptyRates,
  example,
  exampleRates,
  loadPlan,
  validTour,
} = require("../lib/director");

const plan = (changes = {}, rates = exampleRates, choice = auto, locks = {}) =>
  calculate({ ...example, ...changes }, rates, choice, locks);

const quote = {
  id: "quote",
  requestId: "request",
  label: "RFQ",
  source: "supplier",
  service: "transport",
  origin: example.origin,
  destination: example.destination,
  date: example.day,
  price: 18_765_432,
  currency: "UZS",
  unit: "offer_total",
  status: "responded",
  tax: "unknown",
};

test("Kamchik has a hard passenger limit independent of baggage capacity", () => {
  for (const seats of [0, -1, 1.5, 9, 14, 54]) {
    assert.throws(() => loadPlan(54, 0, seats, 4), RangeError);
  }
  assert.throws(() => loadPlan(1, 1, 8, 0), RangeError);
  assert.deepEqual(
    loadPlan(54, 0, 8, 3).map((v) => v.people),
    [8, 8, 8, 8, 8, 8, 6],
  );
  for (const cap of [7, 8]) {
    for (const people of [1, 7, 8, 9, 15, 16, 17, 56, 57, 120, 261]) {
      for (const bags of [0, 1, 3, 4, 21, 22, 300]) {
        const vans = loadPlan(people, bags, cap, 3);
        assert.equal(vans.length, Math.max(Math.ceil(people / cap), Math.ceil(bags / 3)));
        assert.equal(
          vans.reduce((sum, van) => sum + van.people, 0),
          people,
        );
        assert.equal(
          vans.reduce((sum, van) => sum + van.bags, 0),
          bags,
        );
        assert.ok(vans.every((van) => van.people >= 0 && van.people <= cap && van.bags >= 0 && van.bags <= 3));
      }
    }
  }
});

test("each crossing uses its own passenger count, van price and baggage allocation", () => {
  const current = plan({ extraIn: 3 });
  assert.deepEqual(current.people, [54, 57]);
  assert.deepEqual(current.carrier.cars, [7, 8]);
  assert.equal(current.freeSeats, 2);
  assert.equal(current.financial.total, 38_100_000);
  assert.equal(current.financial.profit, 9_070_000);
  assert.equal(current.twins, 27);
  const prices = { ...exampleRates, a1: 1_000_000, a2: 1_500_000 };
  assert.equal(plan({ extraIn: 3 }, prices).transport, 7 * prices.a1 + 8 * prices.a2);
  assert.equal(plan({ extraOut: 3 }, prices).transport, 8 * prices.a1 + 7 * prices.a2);
  const bulky = plan({ bags: 22, extraIn: 11 });
  assert.deepEqual(bulky.carriers[0].cars, [8, 9]);
  for (const carrier of bulky.carriers) {
    carrier.legs.forEach((leg, index) => {
      assert.equal(
        leg.reduce((sum, v) => sum + v.people, 0),
        bulky.people[index],
      );
      assert.equal(
        leg.reduce((sum, v) => sum + v.bags, 0),
        22,
      );
      assert.ok(leg.every((v) => v.people <= carrier.cap && v.bags <= carrier.bagSlots));
    });
  }
});

test("tour economics track the eighth van and the minimum sale price for the target margin", () => {
  const original = plan();
  assert.equal(original.carrier.name, "A");
  assert.equal(original.financial.total, 36_700_000);
  assert.equal(original.financial.revenue, 47_170_000);
  assert.equal(original.financial.profit, 10_470_000);
  assert.equal(original.financial.price, 866_000);
  const full = plan({ pax: 55 });
  const next = plan({ pax: 56 });
  assert.deepEqual(full.carrier.cars, [7, 7]);
  assert.equal(full.freeSeats, 0);
  assert.deepEqual(next.carrier.cars, [8, 8]);
  assert.equal(full.financial.profit - next.financial.profit, 2_360_000);
  assert.equal(next.financial.price, 906_000);
  assert.equal(next.financial.reserve, -678_000);
  assert.ok(plan({ pax: 57 }).financial.margin < 20);
  assert.ok(plan({ pax: 58 }).financial.margin >= 20);
  for (const margin of [0, 0.01, 17.85, 20, 89.99, 90]) {
    const { financial: f } = plan({ margin });
    const retained = 10_000 - Math.round(margin * 100);
    assert.equal(f.price % 1_000, 0);
    assert.ok(f.price * example.pax * retained >= f.total * 10_000);
    assert.ok((f.price - 1_000) * example.pax * retained < f.total * 10_000);
  }
});

test("a travelling guide occupies seats and a bed but never contributes to revenue", () => {
  for (const pax of [52, 53]) {
    for (const own of [true, false]) {
      for (const guideTravel of [true, false]) {
        const c = plan({ pax, own, guideTravel, staff: 2, nights: 2 });
        const crew = 2 + Number(guideTravel);
        assert.equal(c.crew, crew);
        assert.deepEqual(c.people, [pax + crew, pax + crew]);
        assert.equal(c.financial.revenue, pax * example.sale);
        assert.equal(c.singles, own ? crew + (pax % 2) : (pax + crew) % 2);
        assert.equal(c.twins * 2 + c.singles, pax + crew);
        assert.equal(c.lodging, 2 * (c.twins * exampleRates.twin + c.singles * exampleRates.single));
      }
    }
  }
  const day = plan({ guide: "none", guideTravel: true, nights: 0, stars: 0 });
  assert.equal(day.crew, 1);
  assert.equal(day.guide, 0);
  assert.equal(day.lodging, 0);
  assert.equal(day.financial.total, day.transport);
});

test("missing tariffs suppress all financial conclusions instead of quoting a partial trip", () => {
  const empty = plan({}, emptyRates);
  assert.deepEqual(empty.missing, ["transport", "hotel", "guide"]);
  assert.equal(empty.financial, null);
  for (const overrides of [{ a2: 0, b1: 0 }, { twin: 0, twinB: 0 }, { guide: 0 }]) {
    assert.equal(plan({}, { ...exampleRates, ...overrides }).financial, null);
  }
  const noSingle = { ...exampleRates, single: 0, singleB: 0 };
  assert.ok(plan({}, noSingle).financial);
  assert.equal(plan({ pax: 52 }, noSingle).financial, null);
  assert.equal(plan({}, { ...exampleRates, a1: 0 }).carrier.name, "B");
  assert.equal(plan({}, { ...exampleRates, a1: 0 }, { ...auto, van: "A" }).financial, null);
  assert.equal(plan({}, exampleRates, { van: "B", room: "B" }).savings, 1_875_000);
});

test("RFQ amounts are full totals, never multiplied by nights, rooms, passengers, vans or legs", () => {
  const hotel = { ...quote, id: "h", service: "hotel", price: 13_000_000 };
  const guide = { ...quote, id: "g", service: "guide", price: 900_000 };
  const locks = { transport: quote, hotel, guide };
  const c = plan({ nights: 3, extraIn: 3 }, { ...emptyRates, extra: 500, per: 1_000 }, auto, locks);
  assert.equal(c.financial.total, quote.price + hotel.price + guide.price + 500 + 53_000);
  assert.equal(c.savings, 0);
  assert.deepEqual(c.carrier.cars, [7, 8]);
  assert.equal(plan({}, exampleRates, auto, { hotel: quote }).financial, null);
  assert.equal(canApply(hotel, { ...example, nights: 0 }), false);
  assert.equal(canApply(guide, { ...example, guide: "none" }), false);
});

test("RFQ outside trip dates, incompatible monetary terms or rejected offers cannot replace estimates", () => {
  for (const status of ["responded", "accepted", "pending"]) {
    assert.ok(canApply({ ...quote, date: "2027-01-10", status }, example));
  }
  for (const value of [
    { date: "2027-01-08" },
    { date: "2027-01-11" },
    { currency: "USD" },
    { currency: "EUR" },
    { price: 0 },
    { price: 1.5 },
    { price: NaN },
    { price: -100 },
    { unit: "per_passenger" },
    { status: "expired" },
    { status: "cancelled" },
    { status: "rejected" },
    { status: "declined" },
  ]) {
    const bad = { ...quote, ...value };
    assert.equal(canApply(bad, example), false);
    assert.equal(plan({}, exampleRates, auto, { transport: bad }).financial, null);
  }
});

test("invalid data cannot generate a price", () => {
  for (const changes of [
    { day: "2027-02-29" },
    { nights: -1 },
    { pax: 0 },
    { staff: 1.2 },
    { bags: -1 },
    { extraOut: -1 },
    { extraIn: -1 },
    { sale: 0 },
    { margin: 100 },
    { destination: "unknown" },
  ]) {
    assert.equal(validTour({ ...example, ...changes }), false);
    assert.throws(() => plan(changes), RangeError);
  }
  assert.throws(() => plan({}, { ...exampleRates, per: -1 }), RangeError);
});
