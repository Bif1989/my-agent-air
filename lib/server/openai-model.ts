// Exact IDs in the 2027-01-14 table. Never match speech models or rewrite custom fine-tunes.
// https://developers.openai.com/api/docs/deprecations
const retiring = new Set([
  "gpt-4o",
  "gpt-4o-2024-08-06",
  "gpt-4o-2024-11-20",
  "gpt-4o-mini",
  "gpt-4o-mini-2024-07-18",
  "gpt-4.1",
  "gpt-4.1-2025-04-14",
  "gpt-4.1-mini",
  "gpt-4.1-mini-2025-04-14",
]);

export function textOptions(value: string | undefined) {
  const id = value?.trim();
  const model = !id || retiring.has(id) ? "gpt-6-luna" : id;
  return model === "gpt-6-luna" ? { model, reasoning: { effort: "none" } } : { model };
}
