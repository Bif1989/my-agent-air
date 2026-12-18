"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { canApply, sum, validTour, type Locked, type Service, type Tour } from "@/lib/director";
import { loadDirectorQuotes, type DirectorQuote } from "@/lib/director-quotes";
import { AUTH_SESSION_CHANGED_EVENT, getStoredSession, SESSION_STORAGE_KEY } from "@/lib/supabase-auth";
import { useUiSettings } from "@/lib/ui-settings";

type Props = { tour: Tour; locks: Locked; onChange: (next: Locked) => void };
type Snapshot = Awaited<ReturnType<typeof loadDirectorQuotes>> & { owner: string; removed: boolean };
const key = (q: DirectorQuote) => q.source + ":" + q.id;
const button =
  "min-h-10 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50";

export default function QuotePanel({ tour, locks, onChange }: Props) {
  const { isRu } = useUiSettings();
  const tr = (ru: string, uz: string) => (isRu ? ru : uz);
  const names = { hotel: tr("Отель", "Mehmonxona"), transport: tr("Транспорт", "Transport"), guide: tr("Гид", "Gid") };
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState("");
  const [confirmed, setConfirmed] = useState("");
  const latest = useRef({ tour, locks, onChange });
  const generation = useRef<symbol | null>(null);
  useEffect(() => {
    latest.current = { tour, locks, onChange };
  }, [tour, locks, onChange]);

  useEffect(() => {
    const owner = getStoredSession()?.user.id;
    function checkUser() {
      if (getStoredSession()?.user.id === owner) return;
      generation.current = null;
      setSnapshot(null);
      setLoading(false);
      setChosen("");
      setConfirmed("");
      latest.current.onChange({});
    }
    function storage(event: StorageEvent) {
      if (!event.key || event.key === SESSION_STORAGE_KEY) checkUser();
    }
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, checkUser);
    window.addEventListener("storage", storage);
    return () => {
      generation.current = null;
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, checkUser);
      window.removeEventListener("storage", storage);
    };
  }, []);

  async function refresh() {
    const ticket = Symbol();
    generation.current = ticket;
    const owner = getStoredSession()?.user.id;
    setLoading(true);
    setFailed(false);
    setSnapshot(null);
    setConfirmed("");
    setChosen("");
    try {
      if (!owner) throw new Error("AUTH_SESSION_MISSING");
      const data = await loadDirectorQuotes();
      if (ticket !== generation.current) return;
      if (getStoredSession()?.user.id !== owner) throw new Error("AUTH_SESSION_CHANGED");
      const current = latest.current;
      const keep: Locked = {};
      for (const locked of Object.values(current.locks)) {
        if (!locked) continue;
        const live = data.quotes.find((item) => key(item) === key(locked));
        if (
          live &&
          JSON.stringify(live) === JSON.stringify(locked) &&
          validTour(current.tour) &&
          canApply(live, current.tour)
        )
          keep[live.service] = live;
      }
      const removed = Object.keys(keep).length !== Object.keys(current.locks).length;
      if (removed) current.onChange(keep);
      setSnapshot({ ...data, owner, removed });
    } catch {
      if (ticket !== generation.current) return;
      latest.current.onChange({});
      setFailed(true);
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }

  function remove(service: Service) {
    const next = { ...locks };
    delete next[service];
    onChange(next);
    setConfirmed("");
  }

  const quote = snapshot?.quotes.find((q) => key(q) === chosen);
  const scope = chosen + JSON.stringify(tour);
  const allowed = quote && validTour(tour) && canApply(quote, tour);
  const applied = quote && locks[quote.service]?.id === quote.id && locks[quote.service]?.source === quote.source;
  function apply() {
    if (!quote || !allowed || confirmed !== scope || loading || !snapshot) return;
    if (getStoredSession()?.user.id !== snapshot.owner) {
      onChange({});
      setSnapshot(null);
      setFailed(true);
      return;
    }
    onChange({ ...locks, [quote.service]: quote });
    setChosen("");
    setConfirmed("");
  }

  const rfqLink = (q: DirectorQuote) => (
    <Link
      href={`/requests/${q.requestId}`}
      prefetch={false}
      target="_blank"
      rel="noopener noreferrer"
      className="text-blue-700 underline underline-offset-2"
    >
      {q.label} ↗
    </Link>
  );
  const describe = (q: DirectorQuote) =>
    [names[q.service], q.date, [q.origin, q.destination].filter(Boolean).join(" → "), sum(q.price) + " " + q.currency]
      .filter(Boolean)
      .join(" · ");

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-slate-900">
          {tr("Предложения по моим RFQ", "Mening RFQ so‘rovlarimga takliflar")}
        </h2>
        <button type="button" className={button} onClick={refresh} disabled={loading}>
          {loading
            ? tr("Загрузка…", "Yuklanmoqda…")
            : snapshot
              ? tr("Обновить", "Yangilash")
              : tr("Загрузить предложения", "Takliflarni yuklash")}
        </button>
      </div>
      <p className="text-xs leading-5 text-slate-500">
        {tr(
          "До 20 последних актуальных заявок. Итог за услугу заменяет расчёт по тарифам. Данные не отправляются партнёрам.",
          "Oxirgi 20 tagacha dolzarb so‘rov. Xizmatning jami narxi tarif hisobini almashtiradi. Hamkorlarga hech narsa yuborilmaydi.",
        )}
      </p>
      {Object.values(locks).map(
        (q) =>
          q && (
            <div
              key={key(q)}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 p-3"
            >
              <div className="min-w-0 break-words">
                <strong>{describe(q)}</strong>
                <div className="text-xs">{rfqLink(q)}</div>
              </div>
              <button type="button" className="min-h-9 font-semibold text-red-700" onClick={() => remove(q.service)}>
                {tr("Убрать", "Olib tashlash")}
              </button>
            </div>
          ),
      )}
      {failed && (
        <p role="alert" className="text-red-700">
          {tr(
            "Загрузка не удалась. Выбранные цены сняты. Повторите запрос.",
            "Yuklashda xatolik. Tanlangan narxlar olib tashlandi. Qayta urining.",
          )}
        </p>
      )}
      {snapshot?.partial && (
        <p role="status" className="text-amber-800">
          {tr("Загружена только часть предложений.", "Takliflarning faqat bir qismi yuklandi.")}
        </p>
      )}
      {snapshot?.removed && (
        <p role="status" className="text-amber-800">
          {tr(
            "Изменённые или недоступные цены сняты. Проверьте смету.",
            "O‘zgargan yoki mavjud bo‘lmagan narxlar olib tashlandi. Smetani tekshiring.",
          )}
        </p>
      )}
      {snapshot &&
        (snapshot.quotes.length === 0 ? (
          <p role="status">
            {tr("В загруженных заявках нет доступных цен.", "Yuklangan so‘rovlarda narxlar topilmadi.")}
          </p>
        ) : (
          <label className="block font-medium">
            {tr("Выберите предложение", "Taklifni tanlang")}
            <select
              className="mt-1 block min-h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-2 text-sm"
              value={chosen}
              onChange={(e) => {
                setChosen(e.target.value);
                setConfirmed("");
              }}
            >
              <option value="">—</option>
              {snapshot.quotes.map((q) => (
                <option key={key(q)} value={key(q)}>
                  {describe(q)} · {q.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      {quote && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
          <strong className="block">{describe(quote)}</strong>
          <div className="text-xs">
            {rfqLink(quote)} ·{" "}
            {quote.source === "supplier"
              ? tr("Ответ поставщика", "Yetkazib beruvchi javobi")
              : quote.status === "accepted"
                ? tr("Принято", "Qabul qilingan")
                : tr("Предложение агента", "Agent taklifi")}
          </div>
          <p className="text-xs">
            {quote.tax === "specified"
              ? tr(
                  "В заявке есть примечание о налогах. Проверьте его.",
                  "So‘rovda soliqlar haqida izoh bor. Tekshiring.",
                )
              : tr("Уточните налоги и сборы.", "Soliq va yig‘imlarni aniqlang.")}
          </p>
          {applied ? (
            <p>{tr("Уже в смете", "Smetaga kiritilgan")}</p>
          ) : !allowed ? (
            <p className="text-amber-800">
              {tr(
                "Проверьте услугу, дату и сумму. Поддерживаются только целые суммы в UZS.",
                "Xizmat, sana va summani tekshiring. Faqat UZS da butun summa qabul qilinadi.",
              )}
            </p>
          ) : (
            <>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1 size-4 shrink-0"
                  checked={confirmed === scope}
                  onChange={(e) => setConfirmed(e.target.checked ? scope : "")}
                />
                <span>
                  {tr(
                    "Проверил даты, маршрут и состав группы. Это итог со всеми сборами за весь объём услуги.",
                    "Sanalar, yo‘nalish va guruh tarkibini tekshirdim. Bu barcha yig‘imlar bilan xizmatning to‘liq summasi.",
                  )}{" "}
                  {quote.service === "transport" &&
                    tr(
                      "Включены оба пути и багаж. Через Камчик только минивэны, до 8 пассажиров в каждом.",
                      "Ikkala yo‘l va bagaj kiritilgan. Qamchiq orqali faqat minivenlar, har birida 8 nafargacha yo‘lovchi.",
                    )}
                  {quote.service === "hotel" &&
                    tr("Сверил номера, ночи и питание.", "Xonalar, tunlar va ovqatlanishni tekshirdim.")}
                  {quote.service === "guide" &&
                    tr("Сверил язык и программу гида.", "Gid tili va dasturini tekshirdim.")}
                </span>
              </label>
              <button type="button" className={button} disabled={confirmed !== scope} onClick={apply}>
                {locks[quote.service]
                  ? tr("Заменить сумму", "Summani almashtirish")
                  : tr("Учесть в смете", "Smetaga kiritish")}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
