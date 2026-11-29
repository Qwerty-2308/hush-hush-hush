import { request } from "./client";

/**
 * Uploads an Excel workbook (.xlsx) to /api/analyze and returns the analysis JSON.
 * The response has an `insight` object only when context is given or allowAi is true.
 *
 * @param {File} file - The .xlsx file to analyze
 * @param {Object} [options]
 * @param {string} [options.context] - What the user wants insight on (max 500 characters)
 * @param {boolean} [options.allowAi=false] - The user agreed to send derived facts to the AI service
 * @returns {Promise<any>}
 */
export async function analyzeWorkbook(file, { context, allowAi = false } = {}) {
  const formData = new FormData();
  const text = typeof context === "string" ? context.trim() : "";
  // Text fields go before the file so a server that stops reading early still sees them.
  if (text) formData.append("context", text);
  if (allowAi === true) formData.append("allowAi", "true");
  formData.append("file", file);

  return await request("/api/analyze", {
    method: "POST",
    body: formData,
  });
}
