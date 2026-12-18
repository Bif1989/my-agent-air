const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseTour } = require("../lib/director-intake.ts");

const full = {
  origin: "Чуст",
  destination: "Самарканд",
  day: "2027-01-09",
  nights: 1,
  pax: 53,
  staff: 1,
  guide: "ru",
  stars: 3,
  breakfast: true,
  margin: 20,
  sale: 890000,
  bags: 12,
  requestedBus: false,
  repeat: false,
  conflicts: [],
};

test("director extracts the full Russian intake, flagging an explicit bus request", () => {
  const input =
    "Чуст — Самарканд, 09.01.2027, 1 ночь. 53 туриста + 1 сопровождающий. Отель 3★ с завтраком. Русскоязычный гид. Нужен автобус. Маржа 20%. Цена 890 000 сум. 12 чемоданов.";
  assert.deepEqual(parseTour(input), { ...full, requestedBus: true });
});

test("director preserves the tour across Uzbek alphabets", () => {
  for (const text of [
    "Çustdan Samarqandga 09.01.2027, 53 turist + 1 rahbar. 1 tun, 3 yulduz, nonuşta. Rus tilida gid. Marja 20%. 890 000 söm. 12 ta çamadon.",
    "Chustdan Samarqandga 09.01.2027, 53 turist + 1 rahbar. 1 tun, 3 yulduz, nonushta. Rus tilida gid. Marja 20%. 890 000 soʻm. 12 ta chamadon.",
    "Чустдан Самарқандга 09.01.2027, 53 турист + 1 раҳбар. 1 тун, 3 юлдуз, нонушта. Рус тилида гид. Маржа 20%. 890 000 сўм. 12 та чамадон.",
  ])
    assert.deepEqual(parseTour(text), full, text);
});

test("director parses the Namangan and English demo variants without defaulting to Chust or 53 tourists", () => {
  assert.deepEqual(
    parseTour(
      "Наманган — Тошкент, 14.03.2027, 24 турист + 1 раҳбар. 1 тун, 3 юлдуз, нонушта. Ўзбек тилида гид. Маржа 20%. 990 000 сўм. 8 та чамадон.",
    ),
    {
      ...full,
      origin: "Наманган",
      destination: "Ташкент",
      day: "2027-03-14",
      pax: 24,
      guide: "uz",
      sale: 990000,
      bags: 8,
    },
  );
  assert.deepEqual(
    parseTour(
      "Chust to Samarkand 09.01.2027. 16 tourists + 1 leader. 1 night, 3 stars, breakfast, English guide, margin 20%, 990000 UZS. 9 bags.",
    ),
    {
      ...full,
      pax: 16,
      guide: "en",
      sale: 990000,
      bags: 9,
    },
  );
});

test("director leaves absent fields and unspecified guide language unresolved in a mixed request", () => {
  assert.deepEqual(parseTour("Andijondan Buxoroga, 17 туристов, gid kerak. 2 nights. Нужен автобус."), {
    origin: "Андижан",
    destination: "Бухара",
    day: null,
    nights: 2,
    pax: 17,
    staff: null,
    guide: null,
    stars: null,
    breakfast: null,
    margin: null,
    sale: null,
    bags: null,
    requestedBus: true,
    repeat: false,
    conflicts: [],
  });
});

test("director distinguishes explicit negatives and zeros from missing fields", () => {
  const tour = parseTour(
    "Qo‘qondan Toshkentga. Без сопровождающего, без багажа, без завтрака. Без гида и без автобуса. Без ночёвки.",
  );
  assert.equal(tour.origin, "Коканд");
  assert.equal(tour.staff, 0);
  assert.equal(tour.bags, 0);
  assert.equal(tour.breakfast, false);
  assert.equal(tour.guide, "none");
  assert.equal(tour.requestedBus, false);
  assert.equal(tour.nights, 0);
});

test("director distinguishes explicit staff, inclusive totals, unlabeled counts and vehicle capacity", () => {
  for (const [text, pax, staff] of [
    ["53 + 1 сопровождающий", 53, 1],
    ["54 человека, из них 1 сопровождающий", 53, 1],
    ["53 туриста, по 8 человек в каждом минивэне", 53, null],
    ["53+1. 7 минивэнов до 8 пассажиров. 27 TWIN.", null, null],
    ["15–18 туристов. Минивэн на 8 человек.", null, null],
    ["8+1 чел, 1 гид, 3 водителя.", null, null],
    ["Чуст. Вместимость 8 чел. Водитель + 1.", null, null],
  ]) {
    const result = parseTour(text);
    assert.deepEqual([result.pax, result.staff], [pax, staff], text);
  }
});

test("director resolves explicit date ranges across months and years in UTC", () => {
  for (const [text, day, nights] of [
    ["09.01.2027–10.01.2027", "2027-01-09", 1],
    ["30.12.2026 — 02.01.2027", "2026-12-30", 3],
    ["09–11.01.2027", "2027-01-09", 2],
    ["2028-02-28 to 2028-03-01", "2028-02-28", 2],
    ["с 15 января 2027 по 17 января 2027", "2027-01-15", 2],
  ]) {
    const result = parseTour(text);
    assert.deepEqual([result.day, result.nights], [day, nights], text);
  }
});

test("director rejects contradictory values, impossible dates and ambiguous destinations", () => {
  for (const [text, field] of [
    ["20.02.2027–19.02.2027", "day"],
    ["29.02.2027", "day"],
    ["09.01.2027–10.01.2027, 2 ночи", "nights"],
    ["Самарканд или Бухара", "destination"],
    ["Ташкент → Чуст", "origin"],
    ["53 туриста, 54 туриста", "pax"],
    ["English guide, гид на русском", "guide"],
    ["Маржа 105%", "margin"],
    ["Цена 890000 сум, цена 910000 сум", "sale"],
  ]) {
    const result = parseTour(text);
    assert.equal(result[field], null, text);
    assert.ok(result.conflicts.length > 0, text);
  }
});

test("director ignores supplier rates, unscoped money and group budgets when extracting sale per traveler", () => {
  for (const text of [
    "Бюджет 45 млн сум",
    "Цена за группу 45 000 000 сум",
    "Стоимость отеля 900 000 сум",
    "Цена отеля 890 000 сум",
    "Цена 890 000 сум за номер",
    "Транспорт 1 500 000 сум",
    "Цена минивэна 1 500 000 сум",
    "Hotel price 700000 UZS",
    "Hotel 3★, 900000 UZS",
    "Group price 45 million UZS",
    "Price 890000 UZS per room",
    "Mehmonxona narxi 790000 so‘m",
    "Guruh uchun narx 30 mln söm",
    "890000 UZS",
    "Цена 720 USD",
  ])
    assert.equal(parseTour(text).sale, null, text);
  const quote = parseTour("Цена отеля 860 000 сум. Цена за человека 1 200 000 сум. Гид 990 000 сум.");
  assert.equal(quote.sale, 1200000);
  assert.equal(quote.pax, null);
  assert.equal(parseTour("Маржа 17,5%. Цена 1,5 млн сум.").sale, 1500000);
  assert.equal(parseTour("890 ming so‘m kishiga").sale, 890000);
});

test("director flags an explicit forwarded message without deduplicating from route alone", () => {
  assert.equal(parseTour("Марғилондан Самарқандга. 10 киши").repeat, false);
  const request = parseTour("Пересланное сообщение. Farğonadan Toşkentga. 10 kişi.");
  assert.equal(request.origin, "Фергана");
  assert.equal(request.destination, "Ташкент");
  assert.equal(request.repeat, true);
  assert.equal(request.pax, 10);
});
