import type { DirectorQuote } from "./director-quotes";

export const origins = ["Чуст", "Наманган", "Андижан", "Фергана", "Коканд", "Маргилан"];
export const destinations = ["Самарканд", "Ташкент", "Бухара"];

export type Tour = {
  origin: string;
  destination: string;
  day: string;
  nights: number;
  pax: number;
  staff: number;
  guide: "ru" | "uz" | "en" | "none";
  guideTravel: boolean;
  stars: number;
  breakfast: boolean;
  bags: number;
  extraOut: number;
  extraIn: number;
  own: boolean;
  margin: number;
  sale: number;
};
export const example: Tour = {
  origin: "Чуст",
  destination: "Самарканд",
  day: "2027-01-09",
  nights: 1,
  pax: 53,
  staff: 1,
  guide: "ru",
  guideTravel: false,
  stars: 3,
  breakfast: true,
  bags: 12,
  extraOut: 0,
  extraIn: 0,
  own: false,
  margin: 20,
  sale: 890000,
};

export const emptyRates = {
  a1: 0,
  a2: 0,
  b1: 0,
  b2: 0,
  twin: 0,
  single: 0,
  twinB: 0,
  singleB: 0,
  guide: 0,
  extra: 0,
  per: 0,
  bagsA: 3,
  bagsB: 4,
};
export type Rates = typeof emptyRates;
export const exampleRates: Rates = {
  ...emptyRates,
  a1: 1400000,
  a2: 1400000,
  b1: 1300000,
  b2: 1300000,
  twin: 600000,
  single: 450000,
  twinB: 625000,
  singleB: 390000,
  guide: 900000,
};

export type Service = "hotel" | "transport" | "guide";
export type Pick = "auto" | "A" | "B";
export type Choices = { van: Pick; room: Pick };
export const auto: Choices = { van: "auto", room: "auto" };
export type Locked = Partial<Record<Service, DirectorQuote>>;
export const sum = (amount: number) => amount.toLocaleString("ru-RU").replace(/\s/g, " ");
export const percent = (amount: number) => amount.toFixed(2).replace(".", ",") + "%";
export function validTour(t: Tour) {
  const inRange = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  const stamp = Date.parse(t.day + "T00:00:00Z");
  return (
    origins.includes(t.origin) &&
    destinations.includes(t.destination) &&
    Number.isFinite(stamp) &&
    new Date(stamp).toISOString().slice(0, 10) === t.day &&
    inRange(t.nights, 0, 30) &&
    inRange(t.pax, 1, 120) &&
    inRange(t.staff, 0, 20) &&
    inRange(t.bags, 0, 300) &&
    inRange(t.extraIn, 0, 120) &&
    inRange(t.extraOut, 0, 120) &&
    (!t.nights || inRange(t.stars, 1, 5)) &&
    inRange(t.sale, 1, 99999999) &&
    Number.isFinite(t.margin) &&
    t.margin >= 0 &&
    t.margin <= 90 &&
    ["none", "ru", "uz", "en"].includes(t.guide)
  );
}

// Capacity is a hard product rule for both Kamchik legs. Prices are per van per leg.
export function loadPlan(passengers: number, bags: number, seats: number, bagSlots: number) {
  if (
    ![passengers, bags, seats, bagSlots].every(Number.isInteger) ||
    passengers < 1 ||
    bags < 0 ||
    seats < 1 ||
    seats > 8 ||
    bagSlots < 1 ||
    passengers > 300 ||
    bags > 300
  )
    throw new RangeError("Invalid van or load");
  const count = Math.max(Math.ceil(passengers / seats), Math.ceil(bags / bagSlots));
  return Array.from({ length: count }, (_, i) => ({
    people: Math.max(0, Math.min(seats, passengers - i * seats)),
    bags: Math.floor(bags / count) + Number(i < bags % count),
  }));
}

export function canApply(q: DirectorQuote, t: Tour) {
  if (
    q.currency !== "UZS" ||
    !Number.isSafeInteger(q.price) ||
    q.price < 1 ||
    q.price > 99999999999 ||
    q.unit !== "offer_total" ||
    !["responded", "pending", "accepted"].includes(q.status)
  )
    return false;
  if (
    q.date &&
    (q.date.slice(0, 10) < t.day ||
      q.date.slice(0, 10) > new Date(Date.parse(t.day) + 86400000 * t.nights).toISOString().slice(0, 10))
  )
    return false;
  return (
    q.service === "transport" ||
    (q.service === "hotel" && t.nights > 0) ||
    (q.service === "guide" && t.guide !== "none")
  );
}

export function calculate(t: Tour, r: Rates, choice: Choices = auto, locks: Locked = {}) {
  if (!validTour(t) || Object.values(r).some((n) => !Number.isSafeInteger(n) || n < 0 || n > 99999999))
    throw new RangeError("Invalid director inputs");
  const crew = t.staff + Number(t.guide !== "none" && t.guideTravel);
  const size = t.pax + crew;
  const people: [number, number] = [size + t.extraOut, size + t.extraIn];
  function van(name: "A" | "B", cap: number, bagSlots: number, out: number, back: number) {
    const legs = people.map((p) => loadPlan(p, t.bags, cap, bagSlots));
    const cars: [number, number] = [legs[0].length, legs[1].length];
    return { name, cap, bagSlots, legs, cars, total: out && back ? out * cars[0] + back * cars[1] : null };
  }
  const carriers = [van("A", 8, r.bagsA, r.a1, r.a2), van("B", 7, r.bagsB, r.b1, r.b2)];
  const singles = t.own ? crew : 0;
  const twins = Math.floor((size - singles) / 2);
  const single = size - twins * 2;
  function hotel(name: "A" | "B", tw: number, sg: number) {
    return {
      name,
      total: !t.nights ? 0 : (twins && !tw) || (single && !sg) ? null : t.nights * (twins * tw + single * sg),
    };
  }
  const hotels = [hotel("A", r.twin, r.single), hotel("B", r.twinB, r.singleB)];
  function pick<T extends { name: string; total: number | null }>(options: T[], pref: Pick) {
    return (
      options.find((o) => o.name === pref) ??
      options.reduce((a, b) => ((a.total ?? Infinity) <= (b.total ?? Infinity) ? a : b))
    );
  }
  const carrier = pick(carriers, choice.van),
    room = pick(hotels, choice.room);
  const fixed = (key: Service, estimate: number | null) => {
    const q = locks[key];
    if (!q) return estimate;
    return q.service === key && canApply(q, t) ? q.price : null;
  };
  const transport = fixed("transport", carrier.total),
    lodging = fixed("hotel", room.total);
  const guide = fixed("guide", t.guide === "none" ? 0 : r.guide || null),
    extra = r.extra + r.per * t.pax;
  const freeSeats = Math.min(...people.map((p, i) => carrier.cars[i] * carrier.cap - p));
  const savings =
    (!locks.transport && transport ? transport - (pick(carriers, "auto").total ?? transport) : 0) +
    (!locks.hotel && lodging ? lodging - (pick(hotels, "auto").total ?? lodging) : 0);
  const missing: Service[] = [];
  if (transport === null) missing.push("transport");
  if (lodging === null) missing.push("hotel");
  if (guide === null) missing.push("guide");
  const total = (transport ?? 0) + (lodging ?? 0) + (guide ?? 0) + extra;
  const revenue = t.sale * t.pax,
    profit = revenue - total;
  // Basis points make the required price round upwards, even close to the margin boundary.
  const retained = 10000 - Math.round(t.margin * 100);
  const financial = missing.length
    ? null
    : {
        total,
        revenue,
        profit,
        margin: (profit * 100) / revenue,
        price: Math.ceil((total * 10) / (retained * t.pax)) * 1000,
        reserve: Math.floor((revenue * retained) / 10000) - total,
      };
  return {
    crew,
    size,
    people,
    carrier,
    room,
    carriers,
    hotels,
    twins,
    singles: single,
    transport,
    lodging,
    guide,
    extra,
    missing,
    freeSeats,
    savings,
    financial,
  };
}
export type Calculation = ReturnType<typeof calculate>;
