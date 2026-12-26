import { authenticatedSupabaseFetch, getStoredSession } from "@/lib/supabase-auth";

export type RequestTargetStatus = "matched" | "notified" | "viewed" | "responded" | "declined";

export type RequestTargetRecord = {
  request_id: string;
  profile_id: string;
  match_score: number;
  distance_km: number | null;
  match_reason: {
    capability_type?: string;
    onboarding_status?: string;
    verified?: boolean;
    capacity?: number | null;
    pax?: number;
    destination?: string | null;
    city?: string | null;
    service_area?: string | null;
    region?: string | null;
    scope_region?: string | null;
    trust_score?: number;
    trust_bonus?: number;
    rating_average?: number | null;
    review_count?: number;
    completed_deals?: number;
  };
  status: RequestTargetStatus;
  push_sent_at: string | null;
  push_outcome: "no_subscription" | "failed" | "disabled" | "sent" | null;
};

const SELECT_FIELDS = "request_id,profile_id,match_score,distance_km,match_reason,status,push_sent_at,push_outcome";

export async function listRequestTargets(requestId: string) {
  const params = new URLSearchParams({
    select: SELECT_FIELDS,
    request_id: `eq.${requestId}`,
    order: "match_score.desc,profile_id.asc",
  });
  const response = await authenticatedSupabaseFetch(`request_targets?${params}`);
  return response.json() as Promise<RequestTargetRecord[]>;
}

export async function listOwnRequestTargets(requestIds: string[]) {
  const session = getStoredSession();
  if (!session) throw new Error("AUTH_SESSION_MISSING");
  const uniqueIds = [...new Set(requestIds.filter(Boolean))].slice(0, 100);
  if (!uniqueIds.length) return [] as RequestTargetRecord[];
  const params = new URLSearchParams({
    select: SELECT_FIELDS,
    request_id: `in.(${uniqueIds.join(",")})`,
    profile_id: `eq.${session.user.id}`,
    order: "match_score.desc,request_id.asc",
  });
  const response = await authenticatedSupabaseFetch(`request_targets?${params}`);
  return response.json() as Promise<RequestTargetRecord[]>;
}

export async function markOwnRequestTargetViewed(requestId: string) {
  const response = await authenticatedSupabaseFetch("rpc/mark_request_target_viewed", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_request_id: requestId }),
  });
  return response.json() as Promise<boolean>;
}

export async function declineOwnRequestTarget(requestId: string) {
  const response = await authenticatedSupabaseFetch("rpc/decline_request_target", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_request_id: requestId }),
  });
  return response.json() as Promise<boolean>;
}

export async function getOwnRequestTarget(requestId: string) {
  const rows = await listOwnRequestTargets([requestId]);
  return rows[0] || null;
}
// Existing owner/admin-authorized RPC. Do not call from realtime polling.
export async function rescoreRequestTargets(requestId: string) {
  await authenticatedSupabaseFetch("rpc/refresh_request_targets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_request_id: requestId, p_limit: 20 }),
  });
}
