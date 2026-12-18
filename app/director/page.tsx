"use client";

import { useEffect, useState } from "react";
import AppShell from "@/app/dashboard/components/app-shell";
import { getCurrentProfile } from "@/app/profile/profile-api";
import { getStoredSession, AUTH_SESSION_CHANGED_EVENT, SESSION_STORAGE_KEY } from "@/lib/supabase-auth";
import { useUiSettings } from "@/lib/ui-settings";
import {
  auto,
  calculate,
  emptyRates,
  example,
  exampleRates,
  percent,
  sum,
  type Tour,
  type Rates,
  type Choices,
  type Locked,
  type Calculation,
} from "@/lib/director";
import { directorDraft } from "@/lib/director-drafts";
import { place, TourEditor, RateEditor } from "./editor";
import QuotePanel from "./quote-panel";
import Advice from "./advice";
import s from "./director.module.css";

export default function DirectorPage() {
  return (
    <AppShell activePath="/director">
      <ActiveAccount />
    </AppShell>
  );
}

function ActiveAccount() {
  const { isRu: ru } = useUiSettings();
  const [account, setAccount] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let revision = 0;
    const owner = getStoredSession()?.user.id;
    const validate = () => {
      const now = ++revision;
      if (!owner || getStoredSession()?.user.id !== owner) {
        setAccount("");
        return;
      }
      getCurrentProfile()
        .then((profile) => {
          if (!active || now !== revision) return;
          const ok = profile?.id === owner && profile?.is_active === true && profile?.registration_status === "active";
          setAccount(ok ? owner : "");
          setFailed(!ok);
        })
        .catch(() => {
          if (active && now === revision) {
            setAccount("");
            setFailed(true);
          }
        });
    };
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === SESSION_STORAGE_KEY) validate();
    };
    const defer = window.setTimeout(validate, 0);
    window.addEventListener("storage", storage);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, validate);
    window.addEventListener("my-agent-air:profile-updated", validate);
    return () => {
      active = false;
      clearTimeout(defer);
      window.removeEventListener("storage", storage);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, validate);
      window.removeEventListener("my-agent-air:profile-updated", validate);
    };
  }, []);
  if (account) return <Workspace key={account} />;
  if (failed)
    return (
      <p role="alert" className="p-6">
        {ru ? "Не удалось подтвердить активный профиль." : "Faol profilni tasdiqlab bo‘lmadi."}{" "}
        <button className="underline" onClick={() => location.reload()}>
          {ru ? "Повторить" : "Qayta urinish"}
        </button>
      </p>
    );
  return <p className="p-6">{ru ? "Проверяем профиль…" : "Profil tekshirilmoqda…"}</p>;
}

const date = (d: string, n = 0) =>
  new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10).split("-").reverse().join(".");
const value = (n: number | null) => (n === null ? "—" : sum(n));
type Tab = "plan" | "vans" | "budget" | "drafts";
function Workspace() {
  const { isRu: ru } = useUiSettings();
  const tr = (a: string, b: string) => (ru ? a : b);
  const [tour, setTour] = useState<Tour>(example);
  const [rates, setRates] = useState<Rates>(exampleRates);
  const [choice, setChoice] = useState<Choices>(auto);
  const [locks, setLocks] = useState<Locked>({});
  const [demo, setDemo] = useState(true);
  const [tab, setTab] = useState<Tab>("plan");
  const [modal, setModal] = useState<"new" | "edit" | "rates" | null>(null);
  const [base, setBase] = useState(tour.pax);
  const [revision, setRevision] = useState(0);
  const c = calculate(tour, rates, choice, locks);
  const f = c.financial;
  const locked = Object.keys(locks).length > 0;
  const tabs = {
    plan: tr("Обзор", "Reja"),
    vans: tr("Минивэны", "Miniven"),
    budget: tr("Смета и RFQ", "Smeta va RFQ"),
    drafts: tr("Тексты", "Matnlar"),
  };
  const names = { hotel: tr("Отель", "Mehmonxona"), transport: tr("Минивэны", "Minivenlar"), guide: tr("Гид", "Gid") };
  const scenario = (pax: number) => calculate({ ...tour, pax }, rates, choice);
  const scenarios = locked
    ? []
    : Array.from({ length: Math.min(120, tour.pax + 8) - Math.max(1, tour.pax - 2) + 1 }, (_, i) => {
        const n = Math.max(1, tour.pax - 2) + i;
        return { n, data: scenario(n) };
      });
  const next = scenarios.find((x) => x.n === tour.pax + 1)?.data.financial;
  const nextLoss = next && f ? Math.max(0, f.profit - next.profit) : 0;
  const dip = scenarios.find(({ n, data }, i) => {
    const prev = scenarios[i - 1]?.data.financial;
    return n > tour.pax && data.financial && prev && data.financial.profit < prev.profit;
  });
  const recovery = scenarios.find(({ n, data }) => n > tour.pax && data.financial && data.financial.reserve >= 0);
  const origin = place(tour.origin, ru),
    destination = place(tour.destination, ru);
  const changePax = (n: number) => {
    if (!locked && n >= 1 && n <= 120) setTour({ ...tour, pax: n });
  };
  function openTab(key: Tab) {
    setTab(key);
    window.scrollTo({ top: 0 });
  }
  function reset(t: Tour, asDemo: boolean) {
    setTour(t);
    setBase(t.pax);
    setRates(asDemo ? exampleRates : emptyRates);
    setDemo(asDemo);
    setChoice(auto);
    setLocks({});
    setRevision((x) => x + 1);
  }
  const moneyCard = (
    <section className={s.profit} aria-live="polite">
      <div className={s.row}>
        <strong>{tr("Валовая прибыль", "Yalpi foyda")}</strong>
        <span className={f && f.reserve < 0 ? s.shortfall : s.tag}>
          {f && percent(f.margin) + " · "}
          {tr("цель", "maqsad")} {tour.margin}%
        </span>
      </div>
      {f ? (
        <>
          <div className={s.number}>
            {sum(f.profit)} <small>UZS</small>
          </div>
          <p>
            {tr("Выручка", "Tushum")} · {tour.pax} × {sum(tour.sale)} = {sum(f.revenue)}
          </p>
          <div className={s.pair}>
            <div>
              {tr("Расходы", "Xarajat")}
              <b>{sum(f.total)}</b>
            </div>
            <div>
              {tr("Цена для цели", "Maqsad narxi")}
              <b>{sum(f.price)}</b>
            </div>
          </div>
          <p>
            {f.reserve < 0
              ? tr("Нужно сэкономить", "Tejash kerak")
              : tr("Запас по расходам", "Qo‘shimcha xarajat chegarasi")}{" "}
            · {sum(Math.abs(f.reserve))} UZS
          </p>
        </>
      ) : (
        <>
          <h2>{tr("Нужны тарифы", "Tariflar kerak")}</h2>
          <p>{c.missing.map((k) => names[k]).join(" · ")}</p>
          <p>
            {tr(
              "Укажите расходы или выберите итоговые суммы из своих RFQ.",
              "Xarajatlarni kiriting yoki RFQ summalarini tanlang.",
            )}
          </p>
        </>
      )}
      <div className={s.actions}>
        <button onClick={() => setModal("rates")}>{tr("Изменить цены", "Narxlarni sozlash")}</button>
        {tab !== "budget" && (
          <button onClick={() => openTab("budget")}>{tr("Открыть смету", "Smetani ochish")} →</button>
        )}
      </div>
    </section>
  );
  const warning = locked ? (
    <p className={s.notice}>
      {tr(
        "В смете итоговые суммы RFQ. Для сравнения размеров группы снимите их в смете или измените тур и подтвердите цены заново.",
        "Smetada RFQ jami summasi bor. Guruhlarni solishtirish uchun uni olib tashlang yoki turni o‘zgartirib, narxlarni qayta tasdiqlang.",
      )}
    </p>
  ) : null;
  const direction = (i: number) => (i === 0 ? tr("Туда", "Borish") : tr("Обратно", "Qaytish"));
  const suggestion = f && (
    <section className={s.card}>
      <h2>{tr("Совет директора", "Direktor tavsiyasi")}</h2>
      {f.reserve < 0 ? (
        <div className={s.notice}>
          {tr("При текущей цене до цели не хватает", "Hozirgi narxda maqsadga yetish uchun yetishmaydi")}{" "}
          {sum(-f.reserve)} UZS.{" "}
          {recovery &&
            tr(
              "Ближайшая группа с нужной маржой при той же цене — ",
              "Shu narxda maqsadga yetish uchun eng yaqin guruh — ",
            ) +
              recovery.n +
              "."}
        </div>
      ) : dip ? (
        <p className={s.info}>
          {tr("При переходе с", "Guruhni")} {dip.n - 1} {tr("до", "dan")} {dip.n}{" "}
          {tr("платящих прибыль снизится на", "to‘lovchiga oshirish foydani quyidagicha kamaytiradi — ")}{" "}
          {sum(scenario(dip.n - 1).financial!.profit - dip.data.financial!.profit)} UZS.
        </p>
      ) : (
        <p className={s.info}>
          {tr(
            "Цель по марже достигнута. Согласуйте время, багаж, состояние перевала и все сборы до продажи.",
            "Marja maqsadiga erishildi. Sotishdan oldin vaqt, yuk, dovon holati va yig‘imlarni tekshiring.",
          )}
        </p>
      )}
      {f.reserve < 0 && f.price <= 99999999 && (
        <button className={s.primary} onClick={() => setTour({ ...tour, sale: f.price })}>
          {tr("Принять плановую цену", "Reja narxini belgilash")} · {sum(f.price)}
        </button>
      )}
      {c.savings > 0 && (
        <button
          onClick={() =>
            setChoice({
              ...auto,
              ...(locks.transport ? { van: choice.van } : {}),
              ...(locks.hotel ? { room: choice.room } : {}),
            })
          }
        >
          {tr("Выбрать дешевле и сэкономить", "Arzon variantga o‘tish")} {sum(c.savings)} UZS
        </button>
      )}
      {warning}
    </section>
  );
  return (
    <div className={s.root}>
      <div className={s.row}>
        <h1>{tr("Директор тура", "Tur direktori")}</h1>
        <button className={s.primary} onClick={() => setModal("new")}>
          + {tr("Новый тур", "Yangi tur")}
        </button>
      </div>
      <div className={s.banner}>
        <div>
          <div className={s.row}>
            <span className={s.badge}>
              {demo ? tr("Пример · условные цены", "Misol · shartli narxlar") : tr("Рабочий расчёт", "Ishchi hisob")}
            </span>
            <button onClick={() => setModal("edit")}>{tr("Изменить", "Tahrirlash")}</button>
          </div>
          <h2>
            {origin} → {destination}
          </h2>
          <p>
            {date(tour.day)}
            {tour.nights > 0 && " – " + date(tour.day, tour.nights)} · {c.size} {tr("в группе", "kishi")}
          </p>
        </div>
        <div className={s.art} aria-hidden="true" />
      </div>
      <div className={s.tabs}>
        {(Object.keys(tabs) as Tab[]).map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => openTab(k)}>
            {tabs[k]}
          </button>
        ))}
      </div>
      {tab === "plan" && (
        <div className={s.grid}>
          <div className={s.col}>
            <section className={s.card}>
              <div className={s.row}>
                <div>
                  <h2>{tr("Платящие", "To‘lovchilar")}</h2>
                  <small>
                    {tr("Без оплаты", "Bepul")} · {c.crew}
                  </small>
                </div>
                <div className={s.counter}>
                  <button disabled={locked || tour.pax === 1} onClick={() => changePax(tour.pax - 1)}>
                    −
                  </button>
                  <strong>{tour.pax}</strong>
                  <button disabled={locked || tour.pax === 120} onClick={() => changePax(tour.pax + 1)}>
                    +
                  </button>
                </div>
              </div>
              <div className={s.actions}>
                <button disabled={locked || tour.pax < 4} onClick={() => changePax(tour.pax - 3)}>
                  −3
                </button>
                <button disabled={locked || tour.pax > 117} onClick={() => changePax(tour.pax + 3)}>
                  +3
                </button>
                <button disabled={locked} onClick={() => changePax(base)}>
                  ↺ {tr("Было", "Avval")} {base}
                </button>
              </div>
              {!f && warning}
              <div className={s.row}>
                <h2>{tr("Камчик", "Qamchiq")}</h2>
                <span className={s.badge}>{tr("Только минивэны · до 8", "Faqat miniven · 8 gacha")}</span>
              </div>
              <div className={s.duo}>
                {c.people.map((n, i) => (
                  <button className={s.leg} key={i} onClick={() => openTab("vans")}>
                    <span>
                      {direction(i)} · {n} {tr("пасс.", "kishi")}
                    </span>
                    <strong>
                      {c.carrier.cars[i]} {tr("авто", "ta")}
                    </strong>
                    <progress value={n} max={c.carrier.cars[i] * c.carrier.cap} />
                    {tr("Свободно", "Bo‘sh")} · {c.carrier.cars[i] * c.carrier.cap - n}
                  </button>
                ))}
              </div>
              <button onClick={() => openTab("vans")}>
                {tr("Проверить рассадку и багаж", "Joylar va yukni ko‘rish")} →
              </button>
            </section>
            <section className={s.card}>
              <h2>{tr("Услуги", "Xizmatlar")}</h2>
              <p>
                {tour.nights
                  ? `${tour.stars}★ · ${c.twins} TWIN + ${c.singles} SGL · ${tour.breakfast ? tr("с завтраком", "nonushta bilan") : tr("без завтрака", "nonushtasiz")}`
                  : tr("Без ночёвки", "Tunashsiz")}
              </p>
              <p>
                {names.guide} ·{" "}
                {tour.guide === "none"
                  ? tr("не нужен", "kerak emas")
                  : tour.guide.toUpperCase() +
                    " · " +
                    (tour.guideTravel ? tr("едет с группой", "guruh bilan") : tr("местный", "mahalliy"))}
              </p>
              <button onClick={() => openTab("drafts")}>
                {tr("Запросы партнёрам и предложение", "Hamkorlar va mijoz uchun matnlar")} →
              </button>
            </section>
          </div>
          <div className={s.col}>
            {moneyCard}
            {suggestion}
            {f && (
              <section className={s.card}>
                <Advice
                  key={JSON.stringify([tour, rates, choice, c.transport, c.lodging, c.guide, locked])}
                  tour={tour}
                  calc={c}
                  nextLoss={nextLoss}
                />
              </section>
            )}
          </div>
        </div>
      )}
      {tab === "vans" && (
        <div className={s.grid}>
          <div className={s.col}>
            {c.carrier.legs.map((leg, i) => (
              <section key={i} className={s.card}>
                <div className={s.row}>
                  <h2>
                    {i ? destination : origin} → {i ? origin : destination}
                  </h2>
                  <span>{date(tour.day, i ? tour.nights : 0)}</span>
                </div>
                <p>
                  {direction(i)} · {c.people[i]} {tr("пассажиров", "yo‘lovchi")} · {tour.bags}{" "}
                  {tr("мест багажа", "ta yuk")}
                </p>
                <div className={s.seats}>
                  {leg.map((car, j) => (
                    <div key={j}>
                      <small>№ {j + 1}</small>
                      <b>
                        {car.people}/{c.carrier.cap}
                      </b>
                      <span>
                        {tr("Багаж", "Yuk")} {car.bags}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <div className={s.col}>
            <section className={s.card}>
              <h2>{tr("Минивэны через Камчик", "Qamchiq orqali minivenlar")}</h2>
              <p className={s.info}>
                {tr(
                  "Автобусы исключены в обе стороны. Не более 8 пассажиров плюс водитель. Подтвердите багажники и допуск перевозчика перед поездкой.",
                  "Avtobus ikkala yo‘nalishda ham chiqarilgan. Haydovchidan tashqari 8 kishigacha. Yuk sig‘imi va tashish ruxsatini tekshiring.",
                )}
              </p>
              {c.carriers.map((v) => (
                <div key={v.name}>
                  {v.name} · {v.cap} {tr("мест", "o‘rin")} · {v.bagSlots} {tr("чемоданов", "chamadon")} ·{" "}
                  {v.cars.join(" + ")} {tr("авто", "ta")} · <b>{value(v.total)} UZS</b>
                </div>
              ))}
              <div className={s.actions}>
                {(["auto", "A", "B"] as const).map((v) => (
                  <button
                    key={v}
                    aria-pressed={choice.van === v}
                    disabled={!!locks.transport}
                    onClick={() => setChoice({ ...choice, van: v })}
                  >
                    {v === "auto" ? tr("По цене", "Narx bo‘yicha") : v}
                  </button>
                ))}
              </div>
              <small>
                {tr(
                  "Расчёт для одного перевозчика за оба переезда. Если нет тарифов, показана схема A. Общая цена RFQ заменяет тариф.",
                  "Bir tashuvchi, ikkala yo‘nalish. Tarif bo‘lmasa A ko‘rsatiladi. RFQ jami narxi tarif o‘rnini egallaydi.",
                )}
              </small>
              <button onClick={() => setModal("edit")}>{tr("Пассажиры и багаж", "Yo‘lovchi va yuk")}</button>
            </section>
            {moneyCard}
          </div>
        </div>
      )}
      {tab === "budget" && (
        <div className={s.grid}>
          <div className={s.col}>
            {moneyCard}
            <section className={s.card}>
              <h2>{tr("Затраты на группу", "Guruh xarajatlari")} · UZS</h2>
              {(
                [
                  ["transport", c.transport],
                  ["hotel", c.lodging],
                  ["guide", c.guide],
                ] as const
              ).map(([k, n]) => (
                <div key={k} className={s.row}>
                  <span>
                    {names[k]}{" "}
                    {locks[k]
                      ? "· RFQ"
                      : k === "transport"
                        ? c.carrier.name
                        : k === "hotel" && tour.nights
                          ? c.room.name
                          : ""}
                  </span>
                  <strong>{value(n)}</strong>
                </div>
              ))}
              <div className={s.row}>
                {tr("Прочие", "Boshqa")}
                <strong>{sum(c.extra)}</strong>
              </div>
              {tour.nights > 0 && (
                <>
                  <h3>{tr("Отели за весь срок", "Jami tunash narxi")}</h3>
                  <div className={s.actions}>
                    {(["auto", "A", "B"] as const).map((v) => (
                      <button
                        key={v}
                        disabled={!!locks.hotel}
                        aria-pressed={choice.room === v}
                        onClick={() => setChoice({ ...choice, room: v })}
                      >
                        {v === "auto"
                          ? tr("По цене", "Narx bo‘yicha")
                          : v + " · " + value(c.hotels[v === "A" ? 0 : 1].total)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <small>
                {tr(
                  "Маржа = валовая прибыль / выручка. Плановую цену округляем вверх до 1 000 сум. Проверьте налоги и комиссии.",
                  "Marja = yalpi foyda / tushum. Narx 1 000 so‘mgacha yuqoriga yaxlitlanadi. Soliq va komissiyalarni tekshiring.",
                )}
              </small>
            </section>
            {suggestion}
          </div>
          <div className={s.col}>
            {demo ? (
              <section className={s.card}>
                <h2>{tr("Предложения партнёров", "Hamkorlar takliflari")}</h2>
                <p>
                  {tr(
                    "Учебный пример не использует цены из кабинета. Для своих предложений откройте новый тур.",
                    "Misolda hisobingizdagi narxlar ishlatilmaydi. Takliflarni ko‘rish uchun yangi tur oching.",
                  )}
                </p>
                <button onClick={() => setModal("new")}>{tr("Новый тур", "Yangi tur")}</button>
              </section>
            ) : (
              <QuotePanel
                key={revision}
                tour={tour}
                locks={locks}
                onChange={(picked) => {
                  // A fixed price covers the explicitly confirmed fleet and room bundle only.
                  setChoice((prev) => ({
                    van: picked.transport ? c.carrier.name : prev.van,
                    room: picked.hotel ? c.room.name : prev.room,
                  }));
                  setLocks(picked);
                }}
              />
            )}
            {!locked && (
              <section className={s.card}>
                <h2>{tr("Сценарии набора", "Guruh variantlari")}</h2>
                <div className={s.scroll}>
                  <table>
                    <thead>
                      <tr>
                        {[
                          tr("Платят", "To‘lov"),
                          tr("Авто ↔", "Avto ↔"),
                          tr("Прибыль", "Foyda"),
                          tr("Маржа", "Marja"),
                        ].map((k) => (
                          <th key={k}>{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {scenarios.map(({ n, data }) => (
                        <tr key={n} className={n === tour.pax ? s.selected : undefined}>
                          <td>
                            <button onClick={() => changePax(n)}>{n}</button>
                          </td>
                          <td>{data.carrier.cars.join(" / ")}</td>
                          <td>{value(data.financial?.profit ?? null)}</td>
                          <td>{data.financial ? percent(data.financial.margin) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <small>
                  {tr(
                    "Нажмите число платящих для пересчёта. Прочерки означают, что не все тарифы заполнены.",
                    "Hisob uchun to‘lovchilar sonini tanlang. Chiziqcha tariflar to‘liq emasligini bildiradi.",
                  )}
                </small>
              </section>
            )}
          </div>
        </div>
      )}
      {tab === "drafts" && <Drafts tour={tour} c={c} demo={demo} key={revision} />}
      <small>
        {tr(
          "Черновик живёт до выхода из раздела. Ничего не бронируется и не рассылается. Состояние перевала и тарифы уточняются отдельно.",
          "Hisob faqat sahifada qoladi. Bron yoki xabar yuborilmaydi. Dovon holati va narxlarni alohida tekshiring.",
        )}
      </small>
      {modal === "rates" && (
        <RateEditor
          rates={rates}
          tour={tour}
          close={() => setModal(null)}
          apply={(r, t) => {
            if (r.bagsA !== rates.bagsA || r.bagsB !== rates.bagsB) {
              setLocks({});
              setRevision((v) => v + 1);
            }
            setRates(r);
            setTour(t);
            setModal(null);
          }}
        />
      )}
      {(modal === "edit" || modal === "new") && (
        <TourEditor
          tour={tour}
          fresh={modal === "new"}
          locked={locked}
          close={() => setModal(null)}
          apply={(t) => {
            if (
              modal === "new" ||
              (!demo &&
                (t.origin !== tour.origin ||
                  t.destination !== tour.destination ||
                  t.day !== tour.day ||
                  t.nights !== tour.nights ||
                  t.stars !== tour.stars ||
                  t.breakfast !== tour.breakfast ||
                  t.guide !== tour.guide))
            ) {
              reset(t, false);
              openTab("budget");
            } else {
              setTour(t);
              setBase(t.pax);
              setLocks({});
              setRevision((v) => v + 1);
            }
            setModal(null);
          }}
        />
      )}
    </div>
  );
}

function Drafts({ tour, c, demo }: { tour: Tour; c: Calculation; demo: boolean }) {
  const { isRu: ru } = useUiSettings();
  const [locale, setLocale] = useState(ru);
  const [type, setType] = useState<Parameters<typeof directorDraft>[0]>("transport");
  const [copy, setCopy] = useState("");
  const text = directorDraft(type, locale, {
    ...tour,
    capacity: c.carrier.cap,
    people: c.people,
    cars: c.carrier.cars,
    twins: c.twins,
    singles: c.singles,
  });
  const names = ru
    ? { transport: "Транспорт", hotel: "Отель", guide: "Гид", offer: "Туристам" }
    : { transport: "Transport", hotel: "Mehmonxona", guide: "Gid", offer: "Mijozga" };
  const output = (demo ? (locale ? "УЧЕБНЫЙ ПРИМЕР" : "O‘QUV MISOLI") + "\n" : "") + text;
  return (
    <section className={s.card}>
      <div className={s.row}>
        <h2>{ru ? "Черновики" : "Qoralamalar"}</h2>
        <div className={s.actions}>
          {[true, false].map((l) => (
            <button
              key={String(l)}
              aria-pressed={locale === l}
              onClick={() => {
                setLocale(l);
                setCopy("");
              }}
            >
              {l ? "RU" : "UZ"}
            </button>
          ))}
        </div>
      </div>
      <div className={s.actions}>
        {(Object.keys(names) as (keyof typeof names)[])
          .filter(
            (k) =>
              (k !== "hotel" || tour.nights) &&
              (k !== "guide" || tour.guide !== "none") &&
              (k !== "offer" || c.financial),
          )
          .map((k) => (
            <button
              key={k}
              aria-pressed={type === k}
              onClick={() => {
                setType(k);
                setCopy("");
              }}
            >
              {names[k]}
            </button>
          ))}
      </div>
      <p className={s.letter}>{output}</p>
      <div className={s.actions}>
        <button
          className={s.primary}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(output);
              setCopy(ru ? "Скопировано" : "Nusxa olindi");
            } catch {
              setCopy(ru ? "Выделите текст и скопируйте вручную." : "Matnni belgilang va nusxa oling.");
            }
          }}
        >
          {ru ? "Скопировать" : "Nusxa olish"}
        </button>
        <span role="status">{copy}</span>
      </div>
    </section>
  );
}
