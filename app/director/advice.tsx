"use client";

import { useEffect, useRef, useState } from "react";
import { percent, sum, type Calculation, type Tour } from "@/lib/director";
import type { DirectorAdvice, DirectorMetrics } from "@/lib/server/director-advice";
import { getStoredSession } from "@/lib/supabase-auth";
import { useUiSettings } from "@/lib/ui-settings";

type Question = "discount" | "cars" | "check";
type Result = { source: "ai" | "rules" | "limit"; advice: DirectorAdvice };
type Props = { tour: Tour; calc: Calculation; nextLoss: number };

export default function Advice({ tour, calc, nextLoss }: Props) {
  const { isRu } = useUiSettings();
  const tr = (ru: string, uz: string) => (isRu ? ru : uz);
  const [question, setQuestion] = useState<Question>("check");
  const [result, setResult] = useState<Result | null>(null);
  const [status, setStatus] = useState<"idle" | "pending" | "auth" | "error">("idle");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const { financial, carrier, people, freeSeats, savings } = calc;
  const target = percent(tour.margin);
  const gap = financial && financial.reserve < 0 ? sum(-financial.reserve) : null;
  const discount = financial ? tour.sale - financial.price : 0;
  const pending = status === "pending";
  const incomplete = tr(
    "Сначала добавьте недостающие тарифы в смете.",
    "Avval smetada yetishmayotgan tariflarni kiriting.",
  );
  const terms = tr(
    "Уточните проезд через перевал в обе даты, итог с налогами и условия отмены.",
    "Har ikki sana uchun dovondan o‘tish shartlarini, soliqlar bilan jami summani va bekor qilish shartlarini tekshiring.",
  );
  const cars = tr(
    `Туда — ${people[0]} пасс., обратно — ${people[1]} пасс. Минивэны по направлениям — ${carrier.cars[0]} и ${carrier.cars[1]}. В каждой машине до ${carrier.cap} пассажиров без водителя. Подтвердите вместимость для багажа группы (${tour.bags} шт.).`,
    `Borishda ${people[0]} ta, qaytishda ${people[1]} ta yo‘lovchi. Borishga ${carrier.cars[0]} ta, qaytishga ${carrier.cars[1]} ta miniven kerak. Har birida haydovchidan tashqari ko‘pi bilan ${carrier.cap} yo‘lovchi. ${tour.bags} ta chamadonga joyni tasdiqlang.`,
  );
  const checks: Partial<Record<DirectorAdvice, string>> = {};
  if (gap && financial)
    checks.review_margin = tr(
      `Маржа ${percent(financial.margin)}. Для цели ${target} сократите расходы группы на ${gap} UZS или до продажи рассчитайте цену от ${sum(financial.price)} UZS с человека.`,
      `Marja ${percent(financial.margin)}. Maqsad ${target} bo‘lsa, guruh xarajatlarini ${gap} UZS ga kamaytiring yoki sotuvdan oldin bir kishiga kamida ${sum(financial.price)} UZS narxni ko‘rib chiqing.`,
    );
  if (savings > 0)
    checks.compare_offers = tr(
      `Разница между вариантами — ${sum(savings)} UZS за группу. Перед заменой проверьте состав услуг и сборы.`,
      `Variantlar orasidagi farq guruh uchun ${sum(savings)} UZS. Almashtirishdan oldin xizmatlar va yig‘imlarni tekshiring.`,
    );
  if (nextLoss > 0)
    checks.check_next_van = tr(
      `При ${tour.pax + 1} платящих прибыль снизится на ${sum(nextLoss)} UZS. Проверьте число машин и размещение до продажи следующего места.`,
      `To‘lovchilar soni ${tour.pax + 1} ga yetsa, foyda ${sum(nextLoss)} UZS ga kamayadi. Keyingi joyni sotishdan oldin mashinalar soni va xonalarni tekshiring.`,
    );
  if (freeSeats <= 2)
    checks.confirm_capacity = tr(
      `На более загруженном переезде свободных мест — ${freeSeats}. Сверьте списки пассажиров и багаж по каждой машине.`,
      `Ko‘proq band yo‘nalishda ${freeSeats} ta bo‘sh joy qoladi. Har bir mashina uchun yo‘lovchilar va yuk ro‘yxatini tekshiring.`,
    );
  checks.verify_terms = terms;

  const questions = {
    check: tr("Что проверить?", "Nimani tekshirish kerak?"),
    discount: tr("Какую скидку дать?", "Qancha chegirma berish mumkin?"),
    cars: tr("Что с машинами?", "Nechta mashina kerak?"),
  };
  const answers: Record<Question, string> = {
    cars,
    check: financial ? Object.values(checks)[0] : incomplete,
    discount: !financial
      ? incomplete
      : discount > 0
        ? tr(
            `При цели ${target} скидка до ${sum(discount)} UZS каждому. Цена после скидки — ${sum(financial.price)} UZS с округлением вверх до 1 000 UZS.`,
            `Maqsad ${target} bo‘lsa, har bir kishiga ${sum(discount)} UZS gacha chegirma. Yakuniy narx 1 000 UZS gacha yuqoriga yaxlitlanganda ${sum(financial.price)} UZS.`,
          )
        : (checks.review_margin ??
          tr(
            "При текущей марже и округлении до 1 000 UZS скидку не планируйте.",
            "Joriy marja va 1 000 UZS gacha yaxlitlashda chegirma bermang.",
          )),
  };

  async function ask() {
    if (!financial || request.current || result) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus("pending");
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const session = getStoredSession();
      if (!session) {
        setStatus("auth");
        return;
      }
      const payload: DirectorMetrics = {
        paid: tour.pax,
        freeSeats: Math.min(1000, freeSeats),
        belowTarget: financial.reserve < 0 ? 1 : 0,
        cheaperOption: savings > 0 ? 1 : 0,
        nextHurts: nextLoss > 0 ? 1 : 0,
      };
      const response = await fetch("/api/ai?mode=director", {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(payload),
      });
      if (response.status === 401 || response.status === 403) {
        setStatus("auth");
        return;
      }
      if (!response.ok && response.status !== 429) throw new Error();
      const data = await response.json();
      if (
        !data ||
        !["ai", "rules"].includes(data.source) ||
        typeof data.advice !== "string" ||
        !Object.hasOwn(checks, data.advice)
      )
        throw new Error();
      if (getStoredSession()?.user.id !== session.user.id) {
        setStatus("auth");
        return;
      }
      if (controller.signal.aborted) throw new Error();
      setResult({ source: response.status === 429 ? "limit" : data.source, advice: data.advice });
      setStatus("idle");
    } catch {
      setStatus("error");
    } finally {
      clearTimeout(timer);
      request.current = null;
    }
  }

  return (
    <div className="space-y-3">
      <h2>{tr("Спросить директора", "Direktordan so‘rash")}</h2>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(questions) as Question[]).map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={question === key}
            onClick={() => setQuestion(key)}
            className="min-h-10 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold aria-pressed:border-blue-600 aria-pressed:bg-blue-50 aria-pressed:text-blue-900 dark:border-slate-600 dark:aria-pressed:bg-blue-900 dark:aria-pressed:text-blue-100"
          >
            {questions[key]}
          </button>
        ))}
      </div>
      <p className="text-sm leading-relaxed" aria-live="polite">
        {answers[question]}
      </p>
      <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700" role="status">
        {result ? (
          <>
            <strong className="text-sm">
              {result.source === "ai"
                ? tr("Приоритет выбрал ИИ", "Ustuvorlikni AI tanladi")
                : result.source === "limit"
                  ? tr("Лимит ИИ · совет по правилам", "AI limiti · qoidalar asosida")
                  : tr("Совет по правилам", "Qoidalar asosida tavsiya")}
            </strong>
            {checks[result.advice] !== answers[question] && (
              <p className="text-sm leading-relaxed">{checks[result.advice]}</p>
            )}
          </>
        ) : (
          <>
            <small className="block text-xs">
              {tr(
                "По кнопке ИИ получит только категории размера группы, загрузки и рисков. Без цен, заявок и личных данных. Действует лимит ИИ.",
                "Tugma bosilganda AI faqat guruh hajmi, bandlik va xavf toifalarini oladi. Narxlar, so‘rovlar va shaxsiy ma’lumotlar yuborilmaydi. AI limiti amal qiladi.",
              )}
            </small>
            <button
              type="button"
              onClick={ask}
              disabled={pending || !financial}
              className="min-h-10 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {pending
                ? tr("Выбираю приоритет…", "Ustuvorlik tanlanmoqda…")
                : tr("Получить оценку ИИ", "AI bahosini olish")}
            </button>
            {status === "auth" && (
              <p className="text-sm">{tr("Войдите в активную учётную запись.", "Faol hisobga kiring.")}</p>
            )}
            {status === "error" && (
              <p className="text-sm">
                {tr(
                  "ИИ недоступен. Расчёты выше работают локально.",
                  "AI mavjud emas. Yuqoridagi hisoblar qurilmada ishlaydi.",
                )}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
