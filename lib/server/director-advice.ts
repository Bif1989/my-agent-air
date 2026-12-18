export type DirectorMetrics = {
  paid: number;
  freeSeats: number;
  belowTarget: 0 | 1;
  cheaperOption: 0 | 1;
  nextHurts: 0 | 1;
};

export type DirectorAdvice =
  | "review_margin"
  | "compare_offers"
  | "check_next_van"
  | "confirm_capacity"
  | "verify_terms";

export function isDirectorMetrics(value: unknown): value is DirectorMetrics {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const m = value as Record<string, unknown>;
  return (
    Object.keys(m).length === 5 &&
    typeof m.paid === "number" &&
    Number.isSafeInteger(m.paid) &&
    m.paid >= 1 &&
    m.paid <= 500 &&
    typeof m.freeSeats === "number" &&
    Number.isSafeInteger(m.freeSeats) &&
    m.freeSeats >= 0 &&
    m.freeSeats <= 1000 &&
    [m.belowTarget, m.cheaperOption, m.nextHurts].every((flag) => flag === 0 || flag === 1)
  );
}

// The first eligible check also serves as the deterministic fallback.
export function directorChecks(m: DirectorMetrics): DirectorAdvice[] {
  const checks: DirectorAdvice[] = [];
  if (m.belowTarget) checks.push("review_margin");
  if (m.cheaperOption) checks.push("compare_offers");
  if (m.nextHurts) checks.push("check_next_van");
  if (m.freeSeats <= 2) checks.push("confirm_capacity");
  checks.push("verify_terms");
  return checks;
}

type ModelResponse = {
  status?: string;
  output_text?: string;
  output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
};

// The provider only ranks pre-approved checks. No raw user text, IDs, exact
// passenger counts, commercial terms or supplier quotes cross this boundary.
export async function chooseDirectorCheck(
  metrics: DirectorMetrics,
  checks: DirectorAdvice[],
  apiKey: string,
  signal: AbortSignal,
): Promise<DirectorAdvice | null> {
  const model = process.env.OPENAI_AI_MODEL?.trim() || "gpt-6-luna";
  const indicators = {
    group: metrics.paid <= 8 ? "small" : metrics.paid <= 32 ? "medium" : "large",
    seats: metrics.freeSeats === 0 ? "full" : metrics.freeSeats <= 2 ? "tight" : "available",
    belowTarget: Boolean(metrics.belowTarget),
    cheaperOption: Boolean(metrics.cheaperOption),
    nextPassengerReducesProfit: Boolean(metrics.nextHurts),
  };
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    cache: "no-store",
    signal,
    body: JSON.stringify({
      model,
      store: false,
      max_output_tokens: 256,
      ...(model === "gpt-6-luna" ? { reasoning: { effort: "none" } } : {}),
      input: [
        {
          role: "system",
          content: [
            "Rank the single most important check before quoting a group tour with minivans.",
            "Use only the permitted codes. Never calculate, set a price, or perform an action.",
            "Prioritize a margin shortfall or a cheaper alternative that may address it.",
            "Otherwise flag profit loss from the next passenger, then tight seats, then supplier terms.",
          ].join(" "),
        },
        { role: "user", content: JSON.stringify(indicators) },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "director_check",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: { advice: { type: "string", enum: checks } },
            required: ["advice"],
          },
        },
      },
    }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as ModelResponse;
  if (data.status !== "completed") return null;
  const parts = data.output?.flatMap((item) => item.content || []) || [];
  if (parts.some((part) => part.type === "refusal")) return null;
  const text = data.output_text || parts.find((part) => part.type === "output_text")?.text;
  if (!text) return null;
  const choice = JSON.parse(text);
  if (!choice || typeof choice !== "object" || Object.keys(choice).length !== 1) return null;
  return checks.find((code) => code === choice.advice) ?? null;
}
