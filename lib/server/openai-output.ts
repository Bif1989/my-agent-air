// One complete text result per application decision. Reasoning items are not answers.
export type OpenAiResponse = {
  status?: string;
  output_text?: string;
  output?: Array<{
    type?: string;
    role?: string;
    status?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
};

export function completedText(data: OpenAiResponse): string | null {
  if (data?.status !== "completed") return null;
  const direct = typeof data.output_text === "string" ? data.output_text.trim() : "";
  if (data.output === undefined) return direct || null;
  if (!Array.isArray(data.output)) return null;
  const messages = data.output.filter(item => item?.type !== "reasoning");
  if (messages.length !== 1) return null;
  const msg = messages[0];
  if (!msg || (msg.type !== undefined && msg.type !== "message") ||
      (msg.role !== undefined && msg.role !== "assistant") ||
      (msg.status !== undefined && msg.status !== "completed")) return null;
  const parts = msg.content;
  if (!Array.isArray(parts) || parts.length !== 1 || parts[0]?.type !== "output_text") return null;
  const text = typeof parts[0].text === "string" ? parts[0].text.trim() : "";
  return text && (!direct || direct === text) ? text : null;
}
