import type { OfferRecord } from "@/app/offers/offers-api";
import type { RequestRecord } from "@/app/requests/requests-api";
import type { SupplierInviteRow } from "@/app/requests/supplier-matching-api";
import { isRequestCurrent, requestFreshnessFilter } from "@/lib/request-freshness";
import { authenticatedSupabaseFetch, getStoredSession } from "@/lib/supabase-auth";

export type DirectorQuote = {
  id: string;
  requestId: string;
  source: "agent" | "supplier";
  service: "hotel" | "transport" | "guide";
  label: string;
  origin: string | null;
  destination: string | null;
  date: string | null;
  price: number;
  currency: string;
  unit: "offer_total";
  status: "pending" | "accepted" | "responded";
  tax: "specified" | "unknown";
};

type Request = Pick<
  RequestRecord,
  "id" | "created_by" | "origin" | "destination" | "travel_date" | "created_at" | "category" | "status"
>;
type Offer = Pick<OfferRecord, "id" | "request_id" | "agent_id" | "price" | "currency" | "status">;
type Invite = Pick<SupplierInviteRow, "id" | "supplier_id" | "status" | "response"> & {
  created_by: string;
  request_id: string;
};

const services = new Map<string, DirectorQuote["service"]>([
  ["Mehmonxona", "hotel"],
  ["Transfer", "transport"],
  ["Gid", "guide"],
]);
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const requestLimit = 20;
const responseLimit = 200;

// Only show a short place name. Addresses, phones, URLs and supplier notes
// should stay on the underlying request, not travel with a selected quote.
function place(value: string | null) {
  const name = value?.trim();
  return name && /^[\p{L}\p{M} ’‘'ʻʼ–—→-]{1,64}$/u.test(name) ? name : null;
}

async function read<T>(table: string, params: Record<string, string>) {
  const response = await authenticatedSupabaseFetch(`${table}?${new URLSearchParams(params)}`);
  const rows: T[] = await response.json();
  if (!Array.isArray(rows)) throw new Error("DIRECTOR_QUOTE_READ_FAILED");
  return rows;
}

export async function loadDirectorQuotes(): Promise<{ quotes: DirectorQuote[]; partial: boolean }> {
  const owner = getStoredSession()?.user.id;
  if (!owner || !uuid.test(owner)) throw new Error("AUTH_SESSION_MISSING");
  function checkAccount() {
    if (getStoredSession()?.user.id !== owner) throw new Error("AUTH_SESSION_CHANGED");
  }

  const rows = await read<Request>("requests", {
    select: "id,created_by,origin,destination,travel_date,created_at,category,status",
    created_by: `eq.${owner}`,
    status: "in.(open,accepted)",
    category: "in.(Mehmonxona,Transfer,Gid)",
    and: `(${requestFreshnessFilter("current")})`,
    order: "created_at.desc,id.desc",
    limit: String(requestLimit + 1),
  });
  checkAccount();
  const requests = new Map<string, Request>();
  for (const row of rows.slice(0, requestLimit)) {
    if (
      row.created_by === owner &&
      uuid.test(row.id) &&
      services.has(row.category) &&
      ["open", "accepted"].includes(row.status) &&
      isRequestCurrent(row)
    )
      requests.set(row.id, row);
  }
  const quotes: DirectorQuote[] = [];
  let partial = rows.length > requestLimit;
  if (!requests.size) return { quotes, partial };

  // Both sources are RLS-protected. Restrict the lookup to the verified
  // request IDs even if the current account also has administrator access.
  const filter = {
    request_id: `in.(${[...requests.keys()].join(",")})`,
    order: "created_at.desc,id.desc",
    limit: String(responseLimit + 1),
  };
  const [offers, invites] = await Promise.allSettled([
    read<Offer>("offers", {
      ...filter,
      select: "id,request_id,agent_id,price,currency,status",
      agent_id: `neq.${owner}`,
      status: "in.(pending,accepted)",
    }),
    read<Invite>("supplier_invites", {
      ...filter,
      select: "id,request_id,created_by,supplier_id,status,response",
      created_by: `eq.${owner}`,
    }),
  ]);
  checkAccount();
  if (offers.status === "rejected" && invites.status === "rejected") throw new Error("DIRECTOR_QUOTE_READ_FAILED");

  // The two offer forms collect a total for the proposed scope. Neither
  // guarantees the dates, quantities, tax inclusion or the number of legs.
  function add(
    row: Offer | Invite,
    price: number | null | undefined,
    currency: string | undefined,
    source: DirectorQuote["source"],
    status: DirectorQuote["status"],
    tax: DirectorQuote["tax"],
  ) {
    const request = requests.get(row.request_id);
    const service = request && services.get(request.category);
    if (
      !request ||
      !service ||
      !uuid.test(row.id) ||
      typeof price !== "number" ||
      !Number.isFinite(price) ||
      price <= 0 ||
      price > 1e12 ||
      !currency ||
      !["UZS", "USD", "EUR", "RUB"].includes(currency)
    )
      return;
    quotes.push({
      id: row.id,
      requestId: request.id,
      source,
      service,
      price,
      currency,
      status,
      tax,
      unit: "offer_total",
      label: `RFQ ${request.id.slice(0, 8)} · ${source === "supplier" ? "S" : "A"} ${row.id.slice(0, 8)}`,
      origin: place(request.origin),
      destination: place(request.destination),
      date: request.travel_date,
    });
  }

  if (offers.status === "fulfilled") {
    partial ||= offers.value.length > responseLimit;
    for (const offer of offers.value.slice(0, responseLimit)) {
      if (offer.agent_id === owner || !uuid.test(offer.agent_id)) continue;
      if (offer.status === "pending" || offer.status === "accepted") {
        add(offer, offer.price, offer.currency, "agent", offer.status, "unknown");
      }
    }
  } else partial = true;

  if (invites.status === "fulfilled") {
    partial ||= invites.value.length > responseLimit;
    const seen = new Set<string>();
    for (const invite of invites.value.slice(0, responseLimit)) {
      if (invite.created_by !== owner || !uuid.test(invite.supplier_id)) continue;
      const key = invite.request_id + ":" + invite.supplier_id;
      if (seen.has(key)) continue;
      seen.add(key); // newest invitation wins, including a decline or a pending update
      const reply = invite.response;
      if (invite.status !== "responded" || reply?.available !== true) continue;
      const terms = /^(?:Налоги и сборы|Soliqlar va yig‘imlar):[ \t]*\S/u.test(reply.comment || "");
      add(invite, reply.price, reply.currency, "supplier", "responded", terms ? "specified" : "unknown");
    }
  } else partial = true;
  return { quotes, partial };
}
