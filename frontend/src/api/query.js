import { request } from "./client";

/**
 * Sends a follow-up question about an already analysed run to POST /api/ask.
 * AI is used only when allowAi is true; the server can still keep it off.
 *
 * @param {Object} params
 * @param {string} params.runId
 * @param {string} params.sourceName
 * @param {string} params.question
 * @param {boolean} [params.allowAi=false]
 * @returns {Promise<any>} {runId, sourceName, status, reason, answer, label, facts}
 */
export async function askQuestion({ runId, sourceName, question, allowAi = false }) {
  return await request("/api/ask", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      runId,
      sourceName,
      question,
      allowAi: allowAi === true,
    }),
  });
}
