const test = require("node:test");
const assert = require("node:assert/strict");
const { directorDraft } = require("../lib/director-drafts");

const trip = {
  origin: "Чуст",
  destination: "Самарканд",
  day: "2027-12-31",
  nights: 1,
  pax: 53,
  staff: 1,
  guide: "ru",
  guideTravel: false,
  stars: 3,
  breakfast: true,
  bags: 12,
  sale: 890000,
  capacity: 8,
  people: [54, 57],
  cars: [7, 8],
  twins: 27,
  singles: 0,
};

test("drafts show each crossing, its passenger count and its own transport needs", () => {
  const draft = directorDraft("transport", true, trip);
  assert.match(draft, /31\.12\.2027 · Чуст → Самарканд · 54 пасс\. · 7 авто/);
  assert.match(draft, /01\.01\.2028 · Самарканд → Чуст · 57 пасс\. · 8 авто/);
  assert.match(draft, /12 мест багажа/);
  assert.match(draft, /не более 8 пассажиров без учёта водителя/);
  assert.doesNotMatch(draft, /автобус/i);
  const extra = directorDraft("transport", false, { ...trip, capacity: 14, cars: [9, 6] });
  assert.match(extra, /Çust → Samarqand · 54 yölovçi · 9 ta miniven/);
  assert.match(extra, /Samarqand → Çust · 57 yölovçi · 8 ta miniven/);
  assert.match(extra, /köpi bilan 8 yölovçi/);
});

test("only the travelling guide needs accommodation, one-way passengers do not", () => {
  assert.match(directorDraft("hotel", true, trip), /54 чел\./);
  const withGuide = { ...trip, guideTravel: true, singles: 1 };
  const hotel = directorDraft("hotel", true, withGuide);
  assert.match(hotel, /55 чел\./);
  assert.match(hotel, /27 TWIN \+ 1 SGL/);
  assert.match(directorDraft("guide", true, withGuide), /на русском языке.*54 чел\./);
  assert.match(directorDraft("guide", false, { ...trip, guide: "en" }), /ingliz tilida/);
});

test("partner drafts omit the selling price, private contacts and unrelated services", () => {
  for (const ru of [true, false]) {
    for (const key of ["transport", "hotel", "guide"]) {
      const draft = directorDraft(key, ru, { ...trip, source: "test@example.com", quote: 7654321 });
      assert.doesNotMatch(draft, /890\s*000|7654321|@|UZS/);
    }
    const day = { ...trip, nights: 0, guide: "none" };
    assert.equal(directorDraft("guide", ru, day), "");
    assert.equal(directorDraft("hotel", ru, day), "");
    const offer = directorDraft("offer", ru, day);
    assert.match(offer, /890 000 UZS/);
    assert.match(offer, /подтверждения|tasdiğidan/);
    assert.doesNotMatch(offer, /отель|гид|mehmonxona|gid|01\.01\.2028/i);
    assert.equal(directorDraft("offer", ru, { ...trip, sale: 0 }), "");
    assert.equal(directorDraft("transport", ru, { ...trip, day: "2027-02-29" }), "");
    assert.equal(directorDraft("hotel", ru, { ...trip, origin: "Чуст\ntest@example.com" }), "");
  }
});
