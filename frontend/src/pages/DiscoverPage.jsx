import React, { useRef, useState } from "react";
import { ChatThread } from "@/components/chat/ChatThread";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { analyzeWorkbook } from "@/api/analysis";
import { explainFinding } from "@/api/explain";
import { askQuestion } from "@/api/query";
import { buildAutoReview } from "@/lib/review";
import { validateWorkbookFile } from "@/lib/fileValidation";
import { describeAi, describeError } from "@/lib/ai";

export function DiscoverPage() {
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      kind: "assistant-welcome",
    },
  ]);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastRun, setLastRun] = useState(null);
  const [explanations, setExplanations] = useState({});
  // AI is off until the user ticks the consent box in the composer.
  const [aiConsent, setAiConsent] = useState(false);

  const hiddenInputRef = useRef(null);
  // What each upload was sent with, so Retry repeats the same input (never wider than the original consent).
  const analyzeOptsRef = useRef(new Map());

  const handleFileSelect = (selectedFile) => {
    setFile(selectedFile);
  };

  const handleFileRemove = () => {
    setFile(null);
  };

  const handleFileDrop = (droppedFile) => {
    if (!droppedFile) return;

    const validationError = validateWorkbookFile(droppedFile);
    if (validationError) {
      setMessages((prev) => [
        ...prev,
        {
          id: `invalid-file-${Date.now()}`,
          kind: "assistant-error",
          error: {
            code: "INVALID_FILE",
            message: validationError,
          },
        },
      ]);
      return;
    }

    setFile(droppedFile);
  };

  const handleOpenGlobalFilePicker = () => {
    if (hiddenInputRef.current) {
      hiddenInputRef.current.value = "";
      hiddenInputRef.current.click();
    }
  };

  const handleAnalyze = async (fileToAnalyze, opts = {}) => {
    const targetFile = fileToAnalyze || file;
    if (!targetFile || loading) return null;
    analyzeOptsRef.current.set(targetFile, { context: opts.context, allowAi: opts.allowAi === true });

    setLoading(true);

    const userMsgId = `user-file-${Date.now()}`;
    const typingMsgId = `typing-analyze-${Date.now()}`;

    // Append user file message and typing indicator
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        kind: "user-file",
        file: targetFile,
      },
      {
        id: typingMsgId,
        kind: "assistant-typing",
        file: targetFile,
      },
    ]);

    // Clear composer attached file
    setFile(null);

    try {
      const data = await analyzeWorkbook(targetFile, {
        context: opts.context,
        allowAi: opts.allowAi === true,
      });
      const review = buildAutoReview(data);

      const runInfo = {
        runId: data.runId,
        sourceName: data.sourceName,
      };
      setLastRun(runInfo);

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === typingMsgId
            ? {
                id: `review-${Date.now()}`,
                kind: "assistant-review",
                result: data,
                review,
                file: targetFile,
              }
            : msg
        )
      );
      if (data.insight) {
        const ai = describeAi(data.insight);
        setMessages((prev) => [
          ...prev,
          {
            id: `insight-${Date.now()}`,
            kind: "assistant-answer",
            answerText: ai.answerText,
            notice: ai.notice,
            rawResponse: data.insight,
          },
        ]);
      }
      return runInfo;
    } catch (err) {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === typingMsgId
            ? {
                id: `error-${Date.now()}`,
                kind: "assistant-error",
                error: {
                  code: err.code || "REQUEST_FAILED",
                  message: err.message || "Failed to analyze workbook.",
                },
                file: targetFile,
              }
            : msg
        )
      );
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleAsk = async (question, overrideRun, allowAi = false) => {
    if (!question || !question.trim()) return;

    const activeRun = overrideRun || lastRun;

    if (!activeRun) {
      setMessages((prev) => [
        ...prev,
        {
          id: `user-text-${Date.now()}`,
          kind: "user-text",
          text: question,
        },
        {
          id: `info-${Date.now()}`,
          kind: "assistant-info",
          message: "Attach a workbook first so I have something to look into.",
        },
      ]);
      return;
    }

    const userMsgId = `user-text-${Date.now()}`;
    const typingMsgId = `typing-ask-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        kind: "user-text",
        text: question,
      },
      {
        id: typingMsgId,
        kind: "assistant-typing",
        label: "Thinking about your question...",
      },
    ]);

    try {
      const response = await askQuestion({
        runId: activeRun.runId,
        sourceName: activeRun.sourceName,
        question,
        allowAi: allowAi === true,
      });

      const { answerText, notice } = describeAi(response);

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === typingMsgId
            ? {
                id: `answer-${Date.now()}`,
                kind: "assistant-answer",
                answerText,
                notice,
                rawResponse: response,
              }
            : msg
        )
      );
    } catch (err) {
      const errorMessage = describeError(err, "An error occurred.");

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === typingMsgId
            ? {
                id: `info-${Date.now()}`,
                kind: "assistant-info",
                message: errorMessage,
              }
            : msg
        )
      );
    }
  };

  const handleComposerSend = async ({ file: targetFile, text: questionText, allowAi }) => {
    if (targetFile) {
      // One submit: the typed text becomes the insight context. A blank text with
      // AI consent asks the server for the basic overview.
      await handleAnalyze(targetFile, { context: questionText, allowAi });
    } else if (questionText) {
      await handleAsk(questionText, undefined, allowAi);
    }
  };

  const handleRetry = (retryFile) => {
    if (retryFile) {
      // Same text as the first attempt. AI stays on only if it was on then AND is still ticked now.
      const original = analyzeOptsRef.current.get(retryFile) || {};
      handleAnalyze(retryFile, {
        context: original.context,
        allowAi: original.allowAi === true && aiConsent === true,
      });
    }
  };

  const handleExplain = async (finding, result) => {
    if (!finding?.findingId || !result?.runId) return;

    const cacheKey = `${result.runId}:${finding.findingId}`;

    // Cache per runId:findingId so repeated clicks do not re-call the API
    // A result fetched with AI off may be fetched again once the user turns AI on.
    const cached = explanations[cacheKey];
    const upgradeToAi = aiConsent === true && !cached?.loading && cached?.status && cached.aiRequested !== true;
    if (!upgradeToAi && (cached?.loading || cached?.status || cached?.error)) {
      return;
    }

    // Keep what we already have while an AI upgrade is fetched.
    setExplanations((prev) => ({
      ...prev,
      [cacheKey]: upgradeToAi ? { ...cached, loading: true } : { loading: true },
    }));

    try {
      const response = await explainFinding({
        runId: result.runId,
        findingId: finding.findingId,
        sourceName: result.sourceName,
        allowAi: aiConsent === true,
      });

      setExplanations((prev) => ({
        ...prev,
        [cacheKey]: {
          loading: false,
          aiRequested: aiConsent === true,
          status: response.status,
          reason: response.reason,
          explanation: response.explanation,
          deterministicExplanation:
            response.deterministicExplanation ||
            result.explanations?.[finding.findingId] ||
            null,
        },
      }));
    } catch (err) {
      if (upgradeToAi) {
        // A failed AI upgrade must not throw away the good deterministic explanation.
        setExplanations((prev) => ({
          ...prev,
          [cacheKey]: { ...cached, loading: false, aiRequested: true, aiError: err.message || "AI explanation failed." },
        }));
        return;
      }
      setExplanations((prev) => ({
        ...prev,
        [cacheKey]: {
          loading: false,
          error: {
            code: err.code || "EXPLAIN_FAILED",
            message: err.message || "Failed to retrieve explanation.",
          },
          deterministicExplanation: result.explanations?.[finding.findingId] || null,
        },
      }));
    }
  };

  return (
    <div className="flex flex-col h-screen max-h-screen">
      {/* Hidden global input for drag-and-drop / welcome clicks */}
      <input
        ref={hiddenInputRef}
        type="file"
        accept=".xlsx"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFileDrop(e.target.files[0]);
          }
        }}
        className="hidden"
      />

      {/* Main chat messages container */}
      <ChatThread
        messages={messages}
        onFileDrop={handleFileDrop}
        onFilePickerOpen={handleOpenGlobalFilePicker}
        onRetry={handleRetry}
        onExplain={handleExplain}
        explanations={explanations}
      />

      {/* Composer pinned at the bottom */}
      <div className="shrink-0 bg-neutral-50/80 backdrop-blur-xs border-t border-neutral-200/50 pt-2">
        <ChatComposer
          file={file}
          onFileSelect={handleFileSelect}
          onFileRemove={handleFileRemove}
          onSend={handleComposerSend}
          loading={loading}
          aiConsent={aiConsent}
          onAiConsentChange={setAiConsent}
        />
      </div>
    </div>
  );
}
