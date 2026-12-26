import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-config";
import { readBoundedJson } from "@/lib/server/bounded-json";
import { chooseDirectorCheck, directorChecks, isDirectorMetrics } from "@/lib/server/director-advice";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handleDirectorAdvice(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  if (!/^Bearer \S+$/.test(authorization) || authorization.length > 4096) {
    return reply({ code: "UNAUTHORIZED" }, 401);
  }
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20000)]);
  const metrics = await readBoundedJson(request, 512, signal);
  if (!isDirectorMetrics(metrics)) return reply({ code: "INVALID_INPUT" }, 400);

  const headers = { apikey: SUPABASE_KEY, Authorization: authorization };
  const checks = directorChecks(metrics);
  const fallback = { source: "rules", advice: checks[0] };

  try {
    const auth = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers, cache: "no-store", signal });
    if (!auth.ok) return reply({ code: "UNAUTHORIZED" }, 401);
    const user = await auth.json();
    if (!user?.id || user.is_anonymous) return reply({ code: "UNAUTHORIZED" }, 401);

    const url = new URL("/rest/v1/profiles", SUPABASE_URL);
    url.searchParams.set("select", "is_active,registration_status");
    url.searchParams.set("id", `eq.${user.id}`);
    const profile = await fetch(url.toString(), { headers, cache: "no-store", signal });
    if (!profile.ok) return reply({ code: "UNAVAILABLE" }, 503);
    const [actor] = await profile.json();
    if (actor?.is_active !== true || actor.registration_status !== "active") {
      return reply({ code: "ACCOUNT_INACTIVE" }, 403);
    }
  } catch {
    return reply({ code: "UNAVAILABLE" }, 503);
  }

  const key = process.env.OPENAI_API_KEY?.trim();
  // No paid request or quota reservation when there is nothing to rank.
  if (!key || checks.length === 1) return reply(fallback);
  try {
    const quota = await fetch(`${SUPABASE_URL}/rest/v1/rpc/consume_ai_assistant_quota`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
      signal,
    });
    if (!quota.ok) return reply(fallback);
    const limit = await quota.json();
    if (limit?.allowed !== true) {
      if (limit?.code === "ACCOUNT_INACTIVE") return reply({ code: "ACCOUNT_INACTIVE" }, 403);
      if (limit?.code === "AUTH_REQUIRED") return reply({ code: "UNAUTHORIZED" }, 401);
      if (["TOO_FAST", "USER_LIMIT", "GLOBAL_LIMIT"].includes(limit?.code)) {
        return reply({ ...fallback, code: limit.code }, 429);
      }
      return reply(fallback);
    }
    signal.throwIfAborted();
    const advice = await chooseDirectorCheck(metrics, checks, key, signal);
    return reply(advice ? { source: "ai", advice } : fallback);
  } catch {
    return reply(fallback);
  }
}
