"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useUiSettings } from "@/lib/ui-settings";
import { type Rates, type Tour, origins, destinations, validTour } from "@/lib/director";
import { parseTour } from "@/lib/director-intake";
import s from "./director.module.css";

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const { isRu } = useUiSettings();
  return (
    <dialog ref={dialog} onCancel={close} className={s.sheet}>
      <div className={s.heading}>
        <h2>{title}</h2>
        <button type="button" aria-label={isRu ? "Закрыть" : "Yopish"} onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}

function field(
  name: string,
  label: string,
  value: number | null | undefined,
  min = 0,
  max = 99999999,
  optional = false,
) {
  return (
    <label key={name}>
      {label}
      <input
        name={name}
        type="number"
        inputMode={name === "margin" ? "decimal" : "numeric"}
        defaultValue={value ?? ""}
        required={!optional}
        min={min}
        max={max}
        step={name === "margin" ? 0.01 : 1}
        placeholder="—"
      />
    </label>
  );
}
function choice(name: string, label: string, items: Record<string, string>, value: unknown) {
  return (
    <label>
      {label}
      <select name={name} required defaultValue={value == null ? "" : String(value)}>
        <option value="">—</option>
        {Object.entries(items).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
const uz = ["Chust", "Namangan", "Andijon", "Farg‘ona", "Qo‘qon", "Marg‘ilon", "Samarqand", "Toshkent", "Buxoro"];
export function place(city: string, ru: boolean) {
  return ru ? city : (uz[[...origins, ...destinations].indexOf(city)] ?? city);
}
const sampleRu =
  "Чуст — Самарканд, 16.01.2027, 1 ночь. 53 туриста + 1 сопровождающий. Отель 3★ с завтраком. Русскоязычный гид. Автобус. Маржа 20%. Цена 890 000 сум. 12 чемоданов.";
const sampleUz =
  "Çustdan Samarqandga 16.01.2027, 53 turist + 1 rahbar. 1 tun, 3 yulduz, nonuşta. Rus tilida gid. Marja 20%. 890 000 söm. 12 ta çamadon.";

export function TourEditor({
  tour,
  fresh,
  locked,
  apply,
  close,
}: {
  tour: Tour;
  fresh: boolean;
  locked: boolean;
  apply: (value: Tour) => void;
  close: () => void;
}) {
  const { isRu: ru } = useUiSettings();
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ReturnType<typeof parseTour> | null>(null);
  const [nights, setNights] = useState<number | null>(fresh ? null : tour.nights);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const data = fresh ? parsed : tour;
  const opt = (list: string[]) => Object.fromEntries(list.map((city) => [city, place(city, ru)]));
  const duplicate =
    parsed &&
    (parsed.repeat ||
      (parsed.origin === tour.origin &&
        parsed.destination === tour.destination &&
        parsed.day === tour.day &&
        parsed.pax === tour.pax));
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const obj = Object.fromEntries(new FormData(e.currentTarget));
    const num = (k: string) => Number(obj[k]);
    const value: Tour = {
      origin: String(obj.origin),
      destination: String(obj.destination),
      day: String(obj.day),
      nights: num("nights"),
      staff: num("staff"),
      pax: num("pax"),
      bags: num("bags"),
      extraOut: num("extraOut"),
      extraIn: num("extraIn"),
      own: obj.own === "on",
      guide: obj.guide as Tour["guide"],
      guideTravel: obj.guide !== "none" && obj.guideTravel === "on",
      stars: nights ? num("stars") : 0,
      breakfast: !!nights && obj.breakfast === "true",
      sale: num("sale"),
      margin: num("margin"),
    };
    if (!validTour(value)) {
      setError(true);
      return;
    }
    apply(value);
  }
  return (
    <Sheet title={fresh ? (ru ? "Новый тур" : "Yangi tur") : ru ? "Параметры тура" : "Tur shartlari"} close={close}>
      {fresh && (
        <div className={s.col}>
          <label>
            {ru ? "Текст заявки без личных данных" : "Shaxsiy ma’lumotsiz so‘rov matni"}
            <textarea
              maxLength={2000}
              rows={4}
              value={text}
              placeholder={ru ? sampleRu : sampleUz}
              onChange={(e) => {
                setText(e.target.value);
                setParsed(null);
                setNights(null);
                setVersion((v) => v + 1);
              }}
            />
          </label>
          <div className={s.actions}>
            <button
              type="button"
              onClick={() => {
                setText(ru ? sampleRu : sampleUz);
                setParsed(null);
                setVersion((v) => v + 1);
                setNights(null);
              }}
            >
              {ru ? "Вставить пример" : "Misol qo‘yish"}
            </button>
            <button
              className={s.primary}
              type="button"
              disabled={!text.trim()}
              onClick={() => {
                const result = parseTour(text);
                setParsed(result);
                setNights(result.nights);
                setVersion((v) => v + 1);
              }}
            >
              {ru ? "Разобрать заявку" : "So‘rovni ajratish"}
            </button>
          </div>
          <small>
            {ru
              ? "Разбор на устройстве. Проверьте поля или заполните их вручную. Один город назначения."
              : "Matn qurilmada tahlil qilinadi. Maydonlarni tekshiring yoki qo‘lda kiriting. Bitta manzil."}
          </small>
          {parsed?.requestedBus && (
            <p role="status" className={s.notice}>
              {ru
                ? "Автобус исключён. Через Камчик туда и обратно — только минивэны до 8 пассажиров."
                : "Avtobus chiqarildi. Qamchiq orqali har ikki tomonga faqat 8 yo‘lovchigacha minivenlar."}
            </p>
          )}
          {!!parsed?.conflicts.length && (
            <p className={s.notice}>
              {ru ? parsed.conflicts.join(" ") : "Ma’lumotlar zid. Noaniq maydonlarni aniqlashtiring."}
            </p>
          )}
        </div>
      )}
      <form className={s.col} key={version} onSubmit={submit}>
        <div className={s.fields}>
          {choice("origin", ru ? "Из долины" : "Vodiydan", opt(origins), data?.origin)}
          {choice("destination", ru ? "Куда и обратно" : "Manzil va qaytish", opt(destinations), data?.destination)}
          <label>
            {ru ? "Дата выезда" : "Jo‘nash sanasi"}
            <input type="date" name="day" min="2026-01-01" max="2099-12-31" defaultValue={data?.day ?? ""} required />
          </label>
          <label>
            {ru ? "Ночей · 0–30" : "Tunlar · 0–30"}
            <input
              type="number"
              name="nights"
              min={0}
              max={30}
              inputMode="numeric"
              required
              value={nights ?? ""}
              onChange={(e) => setNights(e.target.value === "" ? null : Number(e.target.value))}
            />
          </label>
          {field("pax", ru ? "Платящие · 1–120" : "To‘lovchilar · 1–120", data?.pax, 1, 120)}
          {field("staff", ru ? "Сопровождающие" : "Hamrohlar", data?.staff, 0, 20)}
          {field("bags", ru ? "Чемоданы группы" : "Guruh chamadonlari", data?.bags, 0, 300)}
          {choice(
            "guide",
            ru ? "Гид" : "Gid",
            ru
              ? { ru: "Русский", uz: "Узбекский", en: "Английский", none: "Без гида" }
              : { ru: "Rus", uz: "O‘zbek", en: "Ingliz", none: "Gidsiz" },
            data?.guide,
          )}
          {nights !== 0 && (
            <>
              {choice(
                "stars",
                ru ? "Отель" : "Mehmonxona",
                { "1": "1★", "2": "2★", "3": "3★", "4": "4★", "5": "5★" },
                data?.stars,
              )}
              {choice(
                "breakfast",
                ru ? "Питание" : "Ovqat",
                ru ? { true: "С завтраком", false: "Без завтрака" } : { true: "Nonushta bilan", false: "Nonushtasiz" },
                data?.breakfast,
              )}
            </>
          )}
        </div>
        <label className={s.check}>
          <input type="checkbox" name="guideTravel" defaultChecked={!fresh && tour.guideTravel} />
          {ru
            ? "Гид едет с группой в обе стороны. Иначе встречает в городе."
            : "Gid ikki tomonga birga boradi. Aks holda manzilda kutadi."}
        </label>
        {nights !== 0 && (
          <label className={s.check}>
            <input type="checkbox" name="own" defaultChecked={!fresh && tour.own} />
            {ru ? "Отдельные SGL для сопровождающих и выездного гида" : "Hamroh va birga boruvchi gidga alohida SGL"}
          </label>
        )}
        <h3>{ru ? "Дополнительно только на трансфер" : "Faqat transferga qo‘shimcha"}</h3>
        <div className={s.fields}>
          {field("extraOut", ru ? "Только туда" : "Faqat borish", fresh ? 0 : tour.extraOut, 0, 120)}
          {field("extraIn", ru ? "Только обратно" : "Faqat qaytish", fresh ? 0 : tour.extraIn, 0, 120)}
        </div>
        <small>
          {ru
            ? "Без оплаты и ночёвки. Багаж группы одинаков в обе стороны. Водители в расчёт пассажиров не входят."
            : "To‘lov va tunashsiz. Yuk soni ikki tomonga bir xil. Haydovchi yo‘lovchilar soniga kirmaydi."}
        </small>
        <div className={s.fields}>
          {field("sale", ru ? "Цена за туриста, UZS" : "Bir kishiga, UZS", data?.sale, 1)}
          {field("margin", ru ? "Цель по марже, %" : "Marja maqsadi, %", data?.margin, 0, 90)}
        </div>
        {duplicate && (
          <label className={s.check}>
            <input type="checkbox" required />
            {ru
              ? "Возможен повтор. Я проверил и хочу отдельный расчёт."
              : "Takror bo‘lishi mumkin. Tekshirdim, alohida hisob ochilsin."}
          </label>
        )}
        {fresh && (
          <small>
            {ru
              ? "Новый расчёт заменит открытый. Цены поставщиков нужно будет ввести заново."
              : "Yangi hisob avvalgisini almashtiradi. Yetkazib beruvchi narxlarini yangidan kiriting."}
          </small>
        )}
        {!fresh && (
          <small>
            {ru
              ? "Изменение маршрута, дат, категории, завтрака или языка гида очищает рабочие тарифы."
              : "Yo‘nalish, sana, toifa, nonushta yoki gid tili o‘zgarsa ishchi tariflar tozalanadi."}
          </small>
        )}
        {locked && (
          <p className={s.notice}>
            {ru
              ? "После изменения тура заново подтвердите суммы из RFQ."
              : "Tur o‘zgarsa, RFQ summalarini qayta tasdiqlang."}
          </p>
        )}
        {error && <p role="alert">{ru ? "Проверьте параметры тура." : "Tur parametrlarini tekshiring."}</p>}
        <button className={s.primary}>{ru ? "Рассчитать тур" : "Turni hisoblash"}</button>
      </form>
    </Sheet>
  );
}

export function RateEditor({
  rates,
  tour,
  apply,
  close,
}: {
  rates: Rates;
  tour: Tour;
  apply: (rates: Rates, tour: Tour) => void;
  close: () => void;
}) {
  const { isRu: ru } = useUiSettings();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const next = { ...rates };
    (Object.keys(next) as (keyof Rates)[]).forEach((key) => {
      if (data.has(key)) next[key] = Number(data.get(key));
    });
    apply(next, { ...tour, sale: Number(data.get("sale")), margin: Number(data.get("margin")) });
  }
  const rate = (k: keyof Rates, label: string) => field(k, label, rates[k] || null, 1, 99999999, true);
  return (
    <Sheet title={ru ? "Тарифы · UZS" : "Tariflar · UZS"} close={close}>
      <form className={s.col} onSubmit={submit}>
        <small>
          {ru
            ? "Для сравнения укажите оба варианта или заполните один. Пустая цена означает, что предложения нет. Итоги из RFQ имеют приоритет."
            : "Bir yoki ikkita variant kiriting. Bo‘sh narx taklif yo‘qligini bildiradi. RFQ jami summasi ustuvor."}
        </small>
        <div className={s.fields}>
          {field("sale", ru ? "Цена за туриста" : "Bir kishi uchun", tour.sale, 1)}
          {field("margin", ru ? "Маржа, %" : "Marja, %", tour.margin, 0, 90)}
        </div>
        <h3>{ru ? "За минивэн в одну сторону" : "Bir tomonga bitta miniven"}</h3>
        <div className={s.fields}>
          {rate("a1", ru ? "A · 8 мест · туда" : "A · 8 o‘rin · borish")}
          {rate("a2", ru ? "A · обратно" : "A · qaytish")}
          {rate("b1", ru ? "B · 7 мест · туда" : "B · 7 o‘rin · borish")}
          {rate("b2", ru ? "B · обратно" : "B · qaytish")}
          {field("bagsA", ru ? "Чемоданов в A" : "A · chamadon", rates.bagsA, 1, 20)}
          {field("bagsB", ru ? "Чемоданов в B" : "B · chamadon", rates.bagsB, 1, 20)}
        </div>
        {!!tour.nights && (
          <>
            <h3>{ru ? "За номер за ночь" : "Bir xona, bir tun"}</h3>
            <div className={s.fields}>
              {rate("twin", "A · TWIN")}
              {rate("single", "A · SGL")}
              {rate("twinB", "B · TWIN")}
              {rate("singleB", "B · SGL")}
            </div>
          </>
        )}
        <h3>{ru ? "Другие расходы" : "Qo‘shimcha xarajatlar"}</h3>
        <div className={s.fields}>
          {tour.guide !== "none" && rate("guide", ru ? "Гид за весь тур" : "Gid, butun turga")}
          {field("extra", ru ? "Прочие за группу" : "Guruhga boshqa", rates.extra)}
          {field("per", ru ? "Прочие на платящего" : "Har bir to‘lovchiga", rates.per)}
        </div>
        <small>
          {ru
            ? "Включите местный транспорт, комиссии и налоги, если они не вошли в тарифы."
            : "Tarifdan tashqari mahalliy transport, komissiya va soliqlarni kiriting."}
        </small>
        <button className={s.primary}>{ru ? "Применить тарифы" : "Tariflarni qo‘llash"}</button>
      </form>
    </Sheet>
  );
}
