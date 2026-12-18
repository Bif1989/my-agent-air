// Local, deterministic intake. Null fields must be reviewed before quoting a tour.
export type DirectorIntake = {
  origin: string | null;
  destination: string | null;
  day: string | null;
  nights: number | null;
  pax: number | null;
  staff: number | null;
  guide: "ru" | "uz" | "en" | "none" | null;
  stars: number | null;
  breakfast: boolean | null;
  margin: number | null;
  sale: number | null;
  bags: number | null;
  requestedBus: boolean;
  repeat: boolean;
  conflicts: string[];
};

const letters: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "yo",
  ж: "j",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sh",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
  қ: "q",
  ғ: "g",
  ў: "o",
  ҳ: "h",
  ө: "o",
  ö: "o",
  ğ: "g",
  ş: "sh",
  ç: "ch",
  ı: "i",
};

function normalize(text: string) {
  return text
    .slice(0, 10000)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[а-яёқғўҳөöğşçı]/g, (c) => letters[c])
    .replace(/[‘’'ʼʻ`´ʹ]/g, "")
    .replace(/[–—−‑]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const origins: Record<string, RegExp> = {
  Чуст: /\bchust(?:dan|a|ga|da)?\b/,
  Наманган: /\bnamangan(?:dan|a|ga|da)?\b/,
  Андижан: /\bandi(?:j|zh)[oa]n(?:dan|a|ga|da)?\b/,
  Фергана: /\bf[ae]rg[ao]n[ayue]?(?:dan|ga|da)?\b/,
  Коканд: /\b(?:kokand|qoqon)(?:dan|a|ga|da)?\b/,
  Маргилан: /\bmarg[iy]l[oa]n(?:dan|a|ga|da)?\b/,
};
const destinations: Record<string, RegExp> = {
  Самарканд: /\bsamar[kq]and(?:ga|dan|a|da|e|u)?\b/,
  Ташкент: /\bt[ao]shkent(?:ga|dan|a|da|e|u)?\b/,
  Бухара: /\bbu(?:kh|x|h)[oa]r[aoeyu](?:ga|dan|da)?\b/,
};

function numbers(text: string, pattern: RegExp) {
  return Array.from(text.matchAll(pattern), (match) => Number(match[1].replace(",", ".")));
}

const months = [
  /^(?:yanvar|jan)/,
  /^(?:fevral|feb)/,
  /^mar(?:t|ch)/,
  /^apr/,
  /^ma[yi]/,
  /^(?:iyun|jun)/,
  /^(?:iyul|jul)/,
  /^(?:avgust|aug)/,
  /^(?:sen|sep)/,
  /^(?:okt|oct)/,
  /^no[vy]/,
  /^(?:dek|dec)/,
];

function travelDates(text: string, conflicts: string[]) {
  const days: string[] = [];
  const nights = numbers(text, /\b(\d{1,3})\s*(?:ta\s*)?(?:noch(?:i|ey)?|tun(?:ga)?|kecha|nights?|nites?)\b/g);
  if (/\b(?:bez noch(?:e|yo)vki|bir kunlik|day trip|no overnight)\b/.test(text)) nights.push(0);
  // Only infer nights from two dates explicitly connected as a range.
  const source = text.replace(
    /(^|[^\d./-])(\d{1,2})\s*-\s*(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/g,
    "$1$2.$4.$5 - $3.$4.$5",
  );
  const dates =
    /\b(?:(20\d{2})[./-](\d{1,2})[./-](\d{1,2})|(\d{1,2})[./-](\d{1,2})[./-](20\d{2})|(\d{1,2})[ -]([a-z]{3,10})[ ,.-]+(20\d{2}))\b/g;
  let end = 0;
  let range = false;
  for (const match of source.matchAll(dates)) {
    const year = Number(match[1] || match[6] || match[9]);
    const month = match[8] ? months.findIndex((rx) => rx.test(match[8])) + 1 : Number(match[2] || match[5]);
    if (match[8] && !month) continue;
    const day = Number(match[3] || match[4] || match[7]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      conflicts.push("Проверьте дату поездки. Такого дня нет в календаре.");
      return { days: [], nights };
    }
    if (days.length === 1) range = /^(?:-|po|to)$/.test(source.slice(end, match.index).trim());
    days.push(date.toISOString().slice(0, 10));
    end = match.index + match[0].length;
  }
  if (days.length === 2 && range) {
    const difference = (Date.parse(days[1]) - Date.parse(days[0])) / 86400000;
    if (difference < 0) {
      conflicts.push("Дата возвращения указана раньше выезда.");
      return { days: [], nights };
    }
    days.pop();
    nights.push(difference);
  }
  return { days, nights };
}

function travelerPrices(text: string) {
  const prices: number[] = [];
  const money =
    /\b(\d{1,3}(?:[ .,]\d{3}){1,3}|\d{1,12}(?:[.,]\d{1,2})?)\s*(ming|tys\.?|mln|million|k)?\s*(?:sum(?:ov|a)?|som(?:dan)?|uzs)\b/g;
  const supplierOrTotal =
    /\b(?:itogo|vsego|obsh\w*|grupp\w*|group|guruh\w*|total|jami|byudjet\w*|budjet\w*|budget|otel\w*|hotel\w*|gostinits\w*|me[hx]mon[xh]ona\w*|transport\w*|avtobus\w*|mini[vw][ae]n\w*|gid\w*|guide|nomer\w*|room\w*|xona\w*|noch\w*|nights?|tun|mashin\w*|vehicle|twin|sgl|dbl|rashod\w*|sebestoimost\w*)\b/;
  const person =
    /\b(?:(?:za|na) (?:odnogo |1 )?(?:cheloveka|chel|turista)|per (?:person|tourist|pax)|kishi(?:ga|dan)|odam(?:ga|dan))\b/;
  for (const match of text.matchAll(money)) {
    const preceding = text.slice(Math.max(0, match.index - 100), match.index);
    const before =
      preceding
        .split(/[,;.!?]/)
        .pop()
        ?.trim() || "";
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 50).split(/[,;.!?]/)[0];
    if (supplierOrTotal.test(before) || supplierOrTotal.test(after)) continue;
    // A bare sum is accepted only in the demo's “margin 20%, 990000 UZS” shorthand.
    const marginThenPrice = /\b(?:marja|margin|foyda)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*%\s*[.,;]?\s*$/.test(preceding);
    if (!marginThenPrice && !person.test(before + " " + after) && !/\b(?:tsena|price|narx\w*|prodaja)\b/.test(before))
      continue;
    const amount = match[2]
      ? Number(match[1].replace(/ /g, "").replace(",", ".")) * (/^(?:mln|million)/.test(match[2]) ? 1e6 : 1e3)
      : /^\d+(?:[ .,]\d{3})*$/.test(match[1])
        ? Number(match[1].replace(/[ .,]/g, ""))
        : NaN;
    if (Number.isSafeInteger(amount) && amount > 0) prices.push(amount);
  }
  return prices;
}

function groupCounts(text: string) {
  const staff = numbers(
    text,
    /\b(\d{1,3})\s*(?:ta\s*)?(?:(?:guruh|group|tour)\s*)?(?:soprovo[jz]d\w*|rukovoditel\w*|rahbar\w*|hamroh\w*|kuzatuvchi\w*|leaders?|escorts?|staff|supervisors?)\b/g,
  );
  if (/\b(?:bez (?:soprovo\w*|rukovoditel\w*)|no (?:leader|staff|escort)|(?:rahbar|hamroh)(?:siz| yoq))\b/.test(text))
    staff.push(0);
  const people: number[] = [];
  const counts =
    /\b(\d{1,4})\s*(?:ta\s*)?(?:turist\w*|tourists?|pax|chelovek\w*|chel|gostey|gostya|guests?|people|kishi(?:ga|lik)?|odam(?:ga)?|sayyoh\w*)\b/g;
  for (const match of text.matchAll(counts)) {
    const prefix = text.slice(Math.max(0, match.index - 45), match.index);
    const suffix = text.slice(match.index + match[0].length);
    // Capacity, per-person charges and unlabeled alternatives are not booking counts.
    if (
      /\b(?:po|do|max|up to|vmestimost|capacity|za|per|tsena na|sum na|mini[vw][ea]n na|avtobus na|vehicle for)[: ]+$|\d\s*(?:[-+]|ili|or)\s*$/.test(
        prefix,
      )
    )
      continue;
    if (/^ (?:v kajd\w*|na mashinu|v (?:mini[vw][ea]n|mashine)|per (?:van|car|vehicle)|sigimli)\b/.test(suffix))
      continue;
    people.push(Number(match[1]));
  }
  const plus = text.match(/\b(\d{1,3})\s*\+\s*\d{1,2}\s*(?:soprovo\w*|rahbar\w*|hamroh\w*|leader\w*|rukovoditel\w*)\b/);
  if (plus) people.push(Number(plus[1]));
  const inclusive =
    /\b(?:iz nih|vklyuchaya|including|shu jumladan|shundan|v tom chisle)\s+\d+\s*(?:ta )?(?:soprovo\w*|rahbar\w*|hamroh\w*|leader\w*|rukovoditel\w*)\b/.test(
      text,
    );
  return { people, staff, inclusive };
}

const guideLanguages = {
  ru: "rus(?:s(?:k|ian)\\w*|cha)?|ru",
  uz: "(?:uzbek|ozbek)\\w*|uz",
  en: "(?:angl|ingliz|english)\\w*|en",
};

export function parseTour(text: string): DirectorIntake {
  const s = normalize(text);
  const conflicts: string[] = [];
  function one<T>(label: string, items: T[]): T | null {
    const choices = Array.from(new Set(items));
    if (choices.length > 1) conflicts.push("Уточните поле «" + label + "». В сообщении несколько вариантов.");
    return choices.length === 1 ? choices[0] : null;
  }

  const cities = (set: Record<string, RegExp>) => Object.keys(set).filter((name) => set[name].test(s));
  let origin = one("город отправления", cities(origins));
  let destination = one("город назначения", cities(destinations));
  if (origin && destination) {
    const first = origins[origin].exec(s);
    const last = destinations[destination].exec(s);
    if (
      first &&
      last &&
      last.index < first.index &&
      !/dan$/.test(first[0]) &&
      !/\b(?:iz|from) $/.test(s.slice(0, first.index))
    ) {
      origin = destination = null;
      conflicts.push("Проверьте направление. Для расчёта нужен выезд из Ферганской долины.");
    }
  }
  const { days, nights } = travelDates(s, conflicts);
  const group = groupCounts(s);
  const staff = one("сопровождающие", group.staff);
  let pax = one("число платящих туристов", group.people);
  if (pax !== null && staff !== null && group.inclusive) pax -= staff;
  if (pax !== null && pax <= 0) {
    pax = null;
    conflicts.push("Проверьте число платящих туристов.");
  }
  const baggage = numbers(
    s,
    /\b(\d{1,4})\s*(?:ta\s*)?(?:chemodan\w*|chamadon\w*|bags?|suitcases?|mest[ao]? bagaja|yuk)\b/g,
  );
  if (/\b(?:bez bagaja|no (?:bags|luggage)|yuksiz|bagajsiz)\b/.test(s)) baggage.push(0);
  const meals: boolean[] = [];
  const mealText = s.replace(
    /\b(?:(?:bez|without|no) (?:zavtr\w*|breakfast|nonushta)|nonushta(?:siz| kerak emas)|ro|room only)\b/g,
    () => {
      meals.push(false);
      return " ";
    },
  );
  if (/\b(?:zavtrak\w*|nonushta\w*|breakfast|bb)\b/.test(mealText)) meals.push(true);
  const guides: DirectorIntake["guide"][] = [];
  if (/\b(?:bez gida|gid ne nujen|gid kerak emas|gidsiz|no guide|without (?:a )?guide)\b/.test(s)) guides.push("none");
  for (const key of Object.keys(guideLanguages) as (keyof typeof guideLanguages)[]) {
    const language = guideLanguages[key];
    const before = new RegExp(
      "\\b(?:" + language + ")\\b(?:[- ](?:tilida|tili|speaking|yazyke|tour|local)){0,2}[- ](?:gid|guide)\\w*\\b",
    );
    const after = new RegExp("\\b(?:gid|guide)\\w*[: -]+(?:(?:na|in|po|tili)[: -]+)?(?:" + language + ")\\b");
    if (before.test(s) || after.test(s)) guides.push(key);
  }
  const percentages = numbers(s, /\b(?:marj[aiu]?|margin|foyda)\s*[:=]?\s*(\d{1,3}(?:[.,]\d+)?)\s*%/g).concat(
    numbers(s, /\b(\d{1,3}(?:[.,]\d+)?)\s*%\s*(?:marj[aiu]?|margin|foyda)\b/g),
  );
  let margin = one("целевая маржа", percentages);
  if (margin !== null && margin >= 100) {
    margin = null;
    conflicts.push("Целевая маржа должна быть меньше 100%.");
  }
  const transport = s.replace(
    /\b(?:(?:bez|no|without|ne) (?:avtobus\w*|bus|coach)|avtobus\w* (?:kerak emas|nelzya|ne nujen|taqiqlangan))\b/g,
    "",
  );
  return {
    origin,
    destination,
    day: one("дата выезда", days),
    nights: one("количество ночей", nights),
    pax,
    staff,
    guide: one("язык гида", guides),
    stars: one(
      "категория отеля",
      numbers(s, /\b([1-5])\s*(?:ta )?(?:[★☆*⭐]|-?\s*(?:zve?zd\w*|zvyozd\w*|yulduz\w*|stars?)\b)/g),
    ),
    breakfast: one("завтрак", meals),
    margin,
    sale: one("цена за туриста в сумах", travelerPrices(s)),
    bags: one("количество мест багажа", baggage),
    requestedBus: /\b(?:avtobus\w*|bus(?:es)?|coach)\b/.test(transport),
    repeat: /\b(?:povtor\w*|pereslan\w*|dublikat\w*|dubl|duplicate|repeat|forwarded|qayta yubor\w*|takror\w*)\b/.test(
      s,
    ),
    conflicts,
  };
}
