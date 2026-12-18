export type DraftTour = {
  origin: string;
  destination: string;
  day: string;
  nights: number;
  pax: number;
  staff: number;
  guide: "none" | "ru" | "uz" | "en";
  guideTravel: boolean;
  stars: number;
  breakfast: boolean;
  bags: number;
  sale: number;
  capacity: number;
  people: [number, number];
  cars: [number, number];
  twins: number;
  singles: number;
};

// Only structured fields are rendered. Source messages, contacts, supplier quotes and
// internal financial figures must never flow into a partner-facing request.
const cities = new Map([
  ["Чуст", "Çust"],
  ["Наманган", "Namangan"],
  ["Андижан", "Andijon"],
  ["Фергана", "Farğona"],
  ["Маргилан", "Marğilon"],
  ["Коканд", "Qöqon"],
  ["Самарканд", "Samarqand"],
  ["Ташкент", "Toşkent"],
  ["Бухара", "Buxoro"],
]);

const languages = {
  ru: ["русском", "rus"],
  uz: ["узбекском", "özbek"],
  en: ["английском", "ingliz"],
};

export function directorDraft(key: "transport" | "hotel" | "guide" | "offer", ru: boolean, t: DraftTour): string {
  if (!cities.has(t.origin) || !cities.has(t.destination)) return "";
  const start = new Date(t.day + "T00:00:00Z");
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== t.day) return "";
  if (!Number.isInteger(t.nights) || t.nights < 0 || t.nights > 365) return "";
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + t.nights);
  const format = (day: Date) => day.toISOString().slice(0, 10).split("-").reverse().join(".");
  const first = format(start);
  const last = format(end);
  const dates = t.nights ? `${first} – ${last}` : first;
  const from = ru ? t.origin : cities.get(t.origin);
  const to = ru ? t.destination : cities.get(t.destination);
  const hello = ru ? "Здравствуйте!" : "Assalomu alaykum!";
  const terms = ru
    ? "Сообщите итоговую стоимость со всеми сборами, условия предоплаты и отмены."
    : "Barça yiğimlar bilan yakuniy narxni, oldindan tölov va bekor qiliş şartlarini ayting.";
  const group = t.pax + t.staff;
  const guests = group + Number(t.guide !== "none" && t.guideTravel);
  const hotel = [
    t.stars ? `${t.stars}★` : "",
    ru ? (t.breakfast ? "с завтраком" : "без завтрака") : t.breakfast ? "nonuşta bilan" : "nonuştasiz",
  ]
    .filter(Boolean)
    .join(", ");
  const language = t.guide === "none" ? "" : languages[t.guide][ru ? 0 : 1];

  if (key === "transport") {
    const cap = Math.min(8, t.capacity);
    if (!Number.isInteger(cap) || cap < 1) return "";
    // Retain any extra vans required by luggage and check each crossing independently.
    function leg(i: 0 | 1) {
      const route = i === 0 ? `${first} · ${from} → ${to}` : `${last} · ${to} → ${from}`;
      const cars = Math.max(t.cars[i], Math.ceil(t.people[i] / cap));
      return ru
        ? `${route} · ${t.people[i]} пасс. · ${cars} авто`
        : `${route} · ${t.people[i]} yölovçi · ${cars} ta miniven`;
    }
    const details = [leg(0), leg(1)].join("\n");
    return ru
      ? `${hello} Нужны только минивэны через перевал Камчик в обе стороны. В каждой машине не более ${cap} пассажиров без учёта водителя.\n\n${details}\n\nНа каждом переезде у группы ${t.bags} мест багажа. Подтвердите наличие машин, вместимость багажников, время выезда и условия проезда через перевал в обоих направлениях. ${terms} Укажите цену отдельно за каждый переезд.`
      : `${hello} Qamçiq dovoni orqali boriş va qaytiş uçun faqat minivenlar kerak. Har bir maşinada haydovçidan taşqari köpi bilan ${cap} yölovçi bölsin.\n\n${details}\n\nHar ikki yönalişda guruhda ${t.bags} ta çamadon bor. Maşinalar mavjudligini, yuk siğimini, jönaş vaqtini va dovondan ötiş şartlarini har ikki yönaliş uçun tasdiqlang. ${terms} Har bir yönaliş narxini alohida körsating.`;
  }

  if (key === "hotel") {
    if (!t.nights) return "";
    const rooms = [t.twins && `${t.twins} TWIN`, t.singles && `${t.singles} SGL`].filter(Boolean).join(" + ");
    return ru
      ? `${hello} Нужен отель в городе ${to} для группы из ${guests} чел.\n\n${dates} · ${hotel}\n${rooms}\n\nПодтвердите наличие номеров на весь срок. ${terms}`
      : `${hello} ${to} şahrida ${guests} kişilik guruh uçun mehmonxona kerak.\n\n${dates} · ${hotel}\n${rooms}\n\nButun muddatga xonalar mavjudligini tasdiqlang. ${terms}`;
  }

  if (key === "guide") {
    if (!language) return "";
    const travel = t.guideTravel
      ? ru
        ? `Нужно ехать с группой по маршруту ${from} → ${to} → ${from}.`
        : `${from} → ${to} → ${from} yönalişida guruh bilan birga boriş va qaytiş kerak.`
      : ru
        ? "Нужен местный гид."
        : "Mahalliy gid kerak.";
    return ru
      ? `${hello} Нужна экскурсия на ${language} языке. Город — ${to}. Группа — ${group} чел. Срок поездки — ${dates}.\n\n${travel} Предложите маршрут и доступное время экскурсии. ${terms}`
      : `${hello} ${to} şahrida ${language} tilida ekskursiya kerak. Guruhda ${group} kişi. Safar muddati — ${dates}.\n\n${travel} Ekskursiya yönalişi va vaqtini taklif qiling. ${terms}`;
  }

  if (key !== "offer" || !Number.isSafeInteger(t.sale) || t.sale <= 0) return "";
  const price = t.sale.toLocaleString("ru-RU").replace(/\s/g, " ") + " UZS";
  const services = [
    ru ? "Минивэны через Камчик в обе стороны" : "Qamçiq orqali boriş va qaytiş uçun minivenlar",
    t.nights ? (ru ? `Отель ${hotel}` : `Mehmonxona ${hotel}`) : "",
    language ? (ru ? `Гид на ${language} языке` : `${language} tilida gid`) : "",
  ]
    .filter(Boolean)
    .map((item) => "• " + item)
    .join("\n");
  const route = `${from} → ${to} → ${from}\n${dates}`;
  return ru
    ? `Предварительное предложение\n${route}\n\n${services}\n\nЦена на одного туриста — ${price}.\nСтоимость и наличие мест требуют подтверждения партнёров. Бронирование не оформлено.`
    : `Dastlabki taklif\n${route}\n\n${services}\n\nBir kişi uçun narx — ${price}.\nNarx va joylar hamkorlar tasdiğidan keyin aniqlanadi. Bron qilinmagan.`;
}
