export const AI_CONSENT_TEXT =
  "Use AI in this session (stays on until you untick it). When on, derived counts, activity and route names from the workbook, and the text you type are sent to NVIDIA's AI service. If you click Explain on a finding, that finding's details (evidence text, which can include case ids and workbook text) are sent too. These can contain personal data.";

export const MAX_CONTEXT_CHARS = 500;

/**
 * Turns an AI result ({status, reason, answer}) into text the user can act on.
 * Returns {answerText, notice}. Exactly one of them is normally non-empty.
 */
export function describeAi(result) {
  const answer =
    typeof result?.answer === "string" && result.answer.trim() ? result.answer.trim() : "";
  if (answer) return { answerText: answer, notice: "" };

  const reason = result?.reason || "";
  let notice;
  switch (reason) {
    case "ai_not_requested":
      return { answerText: "", notice: "AI was not used because the AI option is off. Turn it on to get an AI answer." };
    case "ai_disabled":
      return { answerText: "", notice: "AI is switched off on this server. The analysis above is unaffected." };
    case "ai_paused":
      return { answerText: "", notice: "AI is paused for a few minutes after a provider error. The analysis above is unaffected." };
    case "ai_unavailable":
    case "no_api_key":
      notice = "AI is not configured on this server.";
      break;
    default:
      notice = `AI could not answer${reason ? ` (${reason})` : ""}.`;
  }
  return { answerText: "", notice: `${notice} The analysis above is unaffected.` };
}

/** Message for a failed request. Network failures have no code. */
export function describeError(err, fallback) {
  if (err?.code === "RUN_NOT_FOUND") {
    return "This analysis is no longer on the server (it is kept only temporarily). Upload the workbook again.";
  }
  if (!err?.code && !err?.status) {
    return "Could not reach the backend. Check that it is running.";
  }
  return `${err.code ? `${err.code}: ` : ""}${err.message || fallback}`;
}
