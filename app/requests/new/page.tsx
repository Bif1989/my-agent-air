"use client";

import { readRequestDraft, type AssistantDraft } from "@/lib/request-assistant";
import Link from "next/link";
import { loadStagedRequestDraft } from "@/lib/request-draft-storage";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/app/dashboard/components/app-shell";
import RequestForm from "@/app/requests/request-form";
import ActingRoleSelector from "@/app/requests/acting-role-selector";
import { createRequest, type RequestDistributionMode, type RequestPayload } from "@/app/requests/requests-api";
import { getMyBillingRoles } from "@/app/billing/billing-api";
import type { BillingRoleOption } from "@/lib/billing-roles";
import { getStoredSession, type AuthSession } from "@/lib/supabase-auth";
import { UZBEKISTAN_REGIONS, isGeoRegion, type GeoRegion } from "@/lib/geo-regions";
import { useUiSettings } from "@/lib/ui-settings";

export default function NewRequestPage() {
  const router = useRouter();
  const { isRu } = useUiSettings();
  const [draft, setDraft] = useState<AssistantDraft | undefined>();
  const [draftMissing, setDraftMissing] = useState(false);
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [roles, setRoles] = useState<BillingRoleOption[]>([]);
  const [actingRole, setActingRole] = useState("");
  const [distributionMode, setDistributionMode] = useState<RequestDistributionMode>("targeted");
  const [geoRegion, setGeoRegion] = useState<GeoRegion | "">("");

  useEffect(() => {
    const storedSession = getStoredSession();
    if (!storedSession) { window.location.replace("/login"); return; }
    const timeoutId = window.setTimeout(() => {
      setSession(storedSession);
      const params = new URLSearchParams(window.location.search);
      let loaded: AssistantDraft | undefined;
      try { loaded = params.has("draft_id") ? loadStagedRequestDraft(params.get("draft_id"), storedSession.user.id, window.sessionStorage) : readRequestDraft(params.get("draft")); } catch { /* Storage can be disabled. */ }
      setDraft(loaded);
      setDraftMissing((params.has("draft_id") || params.has("draft")) && !loaded);
      void getMyBillingRoles().then((items) => {
        setRoles(items);
        const preferred = items.find((item) => item.isPrimary) || items[0];
        if (preferred) setActingRole(preferred.role);
      }).catch(() => undefined).finally(() => setReady(true));
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  async function handleCreate(payload: RequestPayload) {
    if (!session) throw new Error(isRu ? "Сессия не найдена. Войдите снова." : "Session topilmadi. Qaytadan kiring.");
    if (roles.length > 1 && !actingRole) throw new Error(isRu ? "Выберите направление, от имени которого создаёте запрос." : "So‘rovni qaysi yo‘nalish nomidan yaratayotganingizni tanlang.");
    try {
      const created = await createRequest({ ...payload, distribution_mode: distributionMode, geo_region: distributionMode === "targeted" ? geoRegion || null : null, acting_role: actingRole || roles[0]?.role || null }, session.user.id);
      router.push(`/requests/${created.id}`);
    } catch (error) {
      throw error instanceof Error ? error : new Error(isRu ? "Не удалось создать запрос. Попробуйте ещё раз." : "So‘rovni yaratib bo‘lmadi. Qayta urinib ko‘ring.");
    }
  }

  return (
    <AppShell session={session} activePath="/requests">
      <div className="mx-auto max-w-4xl">
        <Link href="/requests" className="text-sm font-semibold text-blue-600 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500">← {isRu ? "Назад к запросам" : "So‘rovlarga qaytish"}</Link>
        <header className="mt-7">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-600">{isRu ? "НОВАЯ ВОЗМОЖНОСТЬ" : "Yangi imkoniyat"}</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#0b1f3a]">{isRu ? "Создать новый запрос" : "Yangi so‘rov yaratish"}</h1>
          <p className="mt-2 text-sm text-slate-500">{isRu ? "Укажите данные, чтобы партнёры могли отправить точное предложение." : "Hamkor agentlar sizga aniq taklif yuborishi uchun ma’lumotlarni kiriting."}</p>
        </header>
        <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          {draftMissing && <p role="alert" className="mb-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{isRu ? "Черновик недоступен или срок хранения истёк. Откройте его заново из истории AI-чата." : "Qoralama topilmadi yoki saqlash muddati tugadi. Uni AI chat tarixidan qayta oching."}</p>}
          {ready && <>
            <ActingRoleSelector roles={roles} value={actingRole} onChange={setActingRole} isRu={isRu} />
            <fieldset className="mb-7 rounded-2xl border border-slate-200 p-4 sm:p-5">
              <legend className="px-2 text-sm font-semibold text-[#0b1f3a]">{isRu ? "Кому направить запрос?" : "So‘rov kimlarga yuborilsin?"}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${distributionMode === "targeted" ? "border-blue-500 bg-blue-50" : "border-slate-200"}`}>
                  <input type="radio" name="distribution_mode" value="targeted" checked={distributionMode === "targeted"} onChange={() => setDistributionMode("targeted")} className="mt-1 h-4 w-4 shrink-0" />
                  <span><span className="block text-sm font-semibold text-[#0b1f3a]">{isRu ? "Geo-Tender · рекомендуется" : "Geo-Tender · tavsiya etiladi"}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{isRu ? "Подбор партнёров по услуге, месту, вместимости и репутации. География влияет на рейтинг, но не является жёсткой границей." : "Xizmat, manzil, sig‘im va ishonchlilik bo‘yicha hamkorlar saralanadi. Hudud mosligi ustuvor, lekin qat’iy chegara emas."}</span></span>
                </label>
                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${distributionMode === "broadcast" ? "border-amber-500 bg-amber-50" : "border-slate-200"}`}>
                  <input type="radio" name="distribution_mode" value="broadcast" checked={distributionMode === "broadcast"} onChange={() => setDistributionMode("broadcast")} className="mt-1 h-4 w-4 shrink-0" />
                  <span><span className="block text-sm font-semibold text-[#0b1f3a]">{isRu ? "Открытый B2B-тендер" : "Ochiq B2B tender"}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{isRu ? "Доступен участникам рынка с действующим доступом. Возможны уведомления согласно их настройкам." : "Ruxsatga ega faol bozor ishtirokchilari ko‘rishi mumkin. Ularning sozlamalariga muvofiq xabarnoma yuborilishi mumkin."}</span></span>
                </label>
              </div>
              {distributionMode === "targeted" && <div className="mt-4 rounded-xl border border-cyan-100 bg-cyan-50/60 p-4">
                <label className="block text-sm font-semibold text-[#0b1f3a]">{isRu ? "Строго ограничить подбор областью" : "Saralashni faqat tanlangan hudud bilan cheklash"}
                  <select value={geoRegion} onChange={(event) => setGeoRegion(isGeoRegion(event.target.value) ? event.target.value : "")} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm">
                    <option value="">{isRu ? "Без строгого ограничения (обычный Geo-Tender)" : "Qat’iy hudud chegarasisiz (odatiy Geo-Tender)"}</option>
                    {UZBEKISTAN_REGIONS.map((region) => <option key={region} value={region}>{region}</option>)}
                  </select>
                </label>
                <p className="mt-2 text-xs leading-5 text-slate-600">{isRu ? "Система подберёт только партнёров с указанной областью или заявленной зоной обслуживания в ней. Если совпадений нет, запрос не расширяется автоматически." : "Tizim faqat shu hududda joylashgan yoki shu hududda xizmat ko‘rsatishini bildirgan hamkorlarni avtomatik saralaydi. Mos hamkor topilmasa, so‘rov o‘z-o‘zidan kengaytirilmaydi."}</p>
              </div>}
              {distributionMode === "broadcast" && <p role="status" className="mt-3 text-xs leading-5 text-amber-800">{isRu ? "Перед публикацией проверьте, что запрос не содержит персональных данных туристов или конфиденциальных сведений." : "E’lon qilishdan oldin so‘rovda turistlarning shaxsiy yoki maxfiy ma’lumotlari yo‘qligini tekshiring."}</p>}
            </fieldset>
            <RequestForm initialValues={draft} submitLabel={isRu ? "Создать запрос" : "So‘rovni yaratish"} submittingLabel={isRu ? "Создание..." : "Yaratilmoqda..."} onSubmit={handleCreate} />
          </>}
        </section>
      </div>
    </AppShell>
  );
}
