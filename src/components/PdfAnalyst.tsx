import React, { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  FileText,
  UploadCloud,
  Send,
  Cpu,
  BookOpen,
  HelpCircle,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  User,
  Bot,
} from "lucide-react";
import { ReportMetadata } from "../types";
import { getAccessToken } from "../lib/supabase";

interface PdfAnalystProps {
  activeAnalysis: ReportMetadata | null;
  onAnalysisSuccess: (metadata: ReportMetadata) => void;
}

export default function PdfAnalyst({
  activeAnalysis,
  onAnalysisSuccess,
}: PdfAnalystProps) {
  const [file, setFile] = useState<File | null>(null);
  const [projectTag, setProjectTag] = useState("ISL");
  const [year, setYear] = useState(new Date().getFullYear().toString());

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("Awaiting file selection...");

  // Responsive mobile/tablet tab switcher (side-by-side on lg+)
  const [mobileTab, setMobileTab] = useState<"schema" | "tutor">("schema");

  // Tutor Chat states
  const [chatMessages, setChatMessages] = useState<
    { role: "user" | "model"; content: string }[]
  >([]);
  const [chatInput, setChatInput] = useState("");
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (activeAnalysis && activeAnalysis.type === "pdf_analysis") {
      setChatMessages([]);
      setChatError(null);
      setMobileTab("schema");

      getAccessToken()
        .then((token) =>
          fetch(`/api/pdf/chat-history/${activeAnalysis.id}`, {
            headers: { Authorization: `Bearer ${token || ""}` },
          })
        )
        .then((res) => res.json())
        .then((data) => {
          if (!cancelled && data && data.messages) {
            setChatMessages(data.messages);
          }
        })
        .catch((err) => {
          console.error("Failed to load chat history:", err);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [activeAnalysis]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, mobileTab]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
      setAnalysisError(null);
    }
  };

  const convertBase64 = (targetFile: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const fileReader = new FileReader();
      fileReader.readAsDataURL(targetFile);
      fileReader.onload = () => {
        const base64Str = (fileReader.result as string).split(",")[1];
        resolve(base64Str);
      };
      fileReader.onerror = (error) => reject(error);
    });

  const handleUploadAndAnalyze = async () => {
    if (!file) return;
    setIsAnalyzing(true);
    setAnalysisError(null);
    setStatusMessage("Reading file into buffer...");

    try {
      const base64Data = await convertBase64(file);
      setStatusMessage("Dispatching document to Gemini Multi-Modal Analyst...");

      const token = await getAccessToken();
      const res = await fetch("/api/pdf/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token || ""}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          projectTag: projectTag.trim(),
          year: year.trim(),
          fileData: base64Data,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Analysis failed.");
      }

      setStatusMessage("Extraction completed successfully!");
      setIsAnalyzing(false);
      setFile(null);
      onAnalysisSuccess(data);
    } catch (err: any) {
      console.error(err);
      setAnalysisError(err.message || "Failed to analyze paper.");
      setIsAnalyzing(false);
    }
  };

  const handleSendChat = async (messageText: string) => {
    if (!activeAnalysis || !messageText.trim() || isSendingChat) return;

    const userMsg = messageText.trim();
    setChatInput("");
    setChatMessages((prev) => [...prev, { role: "user", content: userMsg }]);
    setIsSendingChat(true);
    setChatError(null);

    try {
      const token = await getAccessToken();
      const res = await fetch("/api/pdf/tutor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token || ""}`,
        },
        body: JSON.stringify({
          reportId: activeAnalysis.id,
          message: userMsg,
        }),
      });

      let data: any = {};
      const contentType = res.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        data = await res.json();
      } else {
        const text = await res.text();
        throw new Error(text || `Request failed with status ${res.status}`);
      }

      if (!res.ok) {
        throw new Error(data.error || "Tutor response failed.");
      }

      setChatMessages((prev) => [...prev, { role: "model", content: data.reply }]);
    } catch (err: any) {
      console.error(err);
      setChatError(err.message || "Tutor failed to respond.");
    } finally {
      setIsSendingChat(false);
    }
  };

  const SUGGESTED_QUESTIONS = [
    "Summarize the key findings of this paper.",
    "Detail the specific details of solution.",
    "Explain the research methodology simply.",
    "What are the main limitations described?",
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col h-full overflow-hidden bg-bg-custom text-gray-200">
      {/* HEADER */}
      <div className="px-4 py-4 sm:px-6 sm:py-5 border-b border-border-custom bg-[#0C0F13]/85 backdrop-blur shrink-0">
        <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#10B981] bg-[#10B981]/10 px-2.5 py-1 rounded border border-[#10B981]/25 inline-block">
          PDF Research Paper Analyst
        </span>
        <h1 className="text-[clamp(1.35rem,1.1rem+1.2vw,1.9rem)] font-serif-editorial font-bold text-white mt-2 tracking-tight leading-snug">
          {activeAnalysis ? activeAnalysis.topic : "Literature review sandbox"}
        </h1>
        <div className="text-[11px] text-gray-400 font-mono mt-1 truncate">
          {activeAnalysis
            ? `FILE: ${activeAnalysis.fileName} | ID: ${activeAnalysis.id}`
            : "Upload a research paper PDF for structured extraction and grounded tutoring."}
        </div>
      </div>

      {/* VIEW A: UPLOADER */}
      {!activeAnalysis && !isAnalyzing && (
        <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-8 overflow-y-auto custom-scroll">
          <div className="max-w-md w-full flex flex-col gap-5 sm:gap-6 bg-[#0D0F13] border border-border-custom p-5 sm:p-8 rounded-2xl shadow-2xl relative">
            <div className="text-center space-y-2">
              <div className="inline-flex p-3 bg-[#16181D] border border-border-custom rounded-2xl text-[#38BDF8] mb-1">
                <UploadCloud className="w-7 h-7" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-serif-editorial font-bold text-white">
                Upload Research Paper
              </h2>
              <p className="text-xs text-gray-400 leading-relaxed">
                Select a PDF document. It will be titled using the project tag and publication year.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="pdf-tag-input"
                  className="text-[10px] font-mono uppercase tracking-wider text-[#38BDF8] font-bold block"
                >
                  Project Tag
                </label>
                <input
                  id="pdf-tag-input"
                  type="text"
                  placeholder="e.g. ISL"
                  value={projectTag}
                  onChange={(e) => setProjectTag(e.target.value)}
                  className="w-full h-11 px-3 bg-[#16181D] border border-[#2D3139] hover:border-gray-500 rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500/60 font-mono font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="pdf-year-input"
                  className="text-[10px] font-mono uppercase tracking-wider text-[#38BDF8] font-bold block"
                >
                  Publication Year
                </label>
                <input
                  id="pdf-year-input"
                  type="text"
                  inputMode="numeric"
                  placeholder="e.g. 2024"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="w-full h-11 px-3 bg-[#16181D] border border-[#2D3139] hover:border-gray-500 rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500/60 font-mono font-bold"
                />
              </div>
            </div>

            <label className="relative border border-dashed border-[#2D3139] hover:border-[#38BDF8]/50 bg-[#16181D]/40 hover:bg-[#16181D]/60 rounded-xl p-6 text-center transition-colors cursor-pointer block">
              <input
                type="file"
                accept="application/pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
              <FileText className="w-8 h-8 text-gray-500 mx-auto mb-2" aria-hidden="true" />
              <span className="text-xs font-mono text-gray-200 block truncate px-2">
                {file ? file.name : "Select PDF Document (Max 25MB)"}
              </span>
              <span className="text-[10px] text-gray-500 block mt-1">
                PDF format only
              </span>
            </label>

            {analysisError && (
              <div
                role="alert"
                className="p-3 bg-red-950/25 border border-red-900/40 rounded-lg text-xs text-red-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{analysisError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleUploadAndAnalyze}
              disabled={!file || !projectTag.trim() || !year.trim()}
              className="w-full min-h-[44px] py-3 bg-[#38BDF8] hover:bg-[#58cbfd] disabled:opacity-40 disabled:pointer-events-none text-black font-mono font-bold text-xs uppercase tracking-wider rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              Run Paper Extraction
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW B: LOADING */}
      {isAnalyzing && (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-6 bg-[#0A0B0E]">
          <div className="max-w-sm w-full text-center space-y-5">
            <div className="relative flex items-center justify-center w-16 h-16 mx-auto">
              <div className="absolute inset-0 rounded-full border-2 border-[#38BDF8]/15" />
              <div className="absolute inset-0 rounded-full border-2 border-t-[#38BDF8] animate-spin" />
              <Cpu className="w-6 h-6 text-[#38BDF8] animate-pulse" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-widest text-[#38BDF8]">
                Parsing Research Paper
              </h2>
              <p className="text-sm text-gray-300 mt-2 leading-relaxed">
                {statusMessage}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* VIEW C: SCHEMA + INTERACTIVE TUTOR */}
      {activeAnalysis && activeAnalysis.type === "pdf_analysis" && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Mobile / Tablet tab switcher */}
          <div
            role="tablist"
            aria-label="PDF analyst views"
            className="lg:hidden tab-scroller bg-[#0D0F13] border-b border-border-custom px-3 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === "schema"}
              onClick={() => setMobileTab("schema")}
              className={`px-4 py-3 text-[11px] font-mono font-bold uppercase tracking-wider whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                mobileTab === "schema" ? "text-white" : "text-gray-500 hover:text-gray-300"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              Extracted Schema
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === "tutor"}
              onClick={() => setMobileTab("tutor")}
              className={`px-4 py-3 text-[11px] font-mono font-bold uppercase tracking-wider whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                mobileTab === "tutor" ? "text-white" : "text-gray-500 hover:text-gray-300"
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              Tutor Chat ({chatMessages.length})
            </button>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* Left Column: Extraction Schema */}
            <div
              className={`lg:col-span-6 flex-col min-h-0 h-full lg:border-r border-[#2D3139] bg-[#0A0B0E] overflow-hidden ${
                mobileTab === "schema" ? "flex" : "hidden lg:flex"
              }`}
            >
              <div className="hidden lg:flex px-6 py-3.5 border-b border-border-custom bg-[#0D0F13] items-center gap-2 shrink-0">
                <BookOpen className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                <span className="text-[11px] font-mono tracking-wider font-bold uppercase text-white">
                  Extracted Literature Review Schema
                </span>
              </div>

              <div className="flex-1 min-h-0 p-5 sm:p-6 md:p-8 overflow-y-auto custom-scroll">
                <div className="max-w-none leading-relaxed text-gray-300 font-sans selection:bg-[#38BDF8]/20 selection:text-white markdown-body">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ node, ...props }) => (
                        <h2
                          className="font-serif-editorial text-xl sm:text-2xl text-white font-bold tracking-tight mb-5 border-b border-border-custom pb-2"
                          {...props}
                        />
                      ),
                      h2: ({ node, ...props }) => (
                        <h3
                          className="font-serif-editorial text-lg sm:text-xl text-white font-semibold tracking-tight mt-6 mb-3 border-b border-[#2D3139]/50 pb-1"
                          {...props}
                        />
                      ),
                      h3: ({ node, ...props }) => (
                        <h4
                          className="font-mono text-xs uppercase tracking-wider text-[#38BDF8] font-bold mt-6 mb-2 border-l-2 border-[#38BDF8] pl-2.5"
                          {...props}
                        />
                      ),
                      p: ({ node, ...props }) => (
                        <p className="text-gray-300 text-sm mb-4 leading-relaxed" {...props} />
                      ),
                      a: ({ node, ...props }) => (
                        <a
                          className="text-[#38BDF8] hover:underline"
                          target="_blank"
                          rel="noopener noreferrer"
                          {...props}
                        />
                      ),
                      li: ({ node, ...props }) => (
                        <li className="text-sm text-gray-300 ml-5 list-disc mt-1" {...props} />
                      ),
                    }}
                  >
                    {activeAnalysis.analysis || ""}
                  </ReactMarkdown>
                </div>
              </div>
            </div>

            {/* Right Column: Tutoring Chat */}
            <div
              className={`lg:col-span-6 flex-col min-h-0 h-full bg-[#0D0F13] overflow-hidden ${
                mobileTab === "tutor" ? "flex" : "hidden lg:flex"
              }`}
            >
              <div className="hidden lg:flex px-6 py-3 border-b border-border-custom bg-[#0C0F13] items-center gap-2 shrink-0">
                <HelpCircle className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                <div>
                  <span className="text-[11px] font-mono tracking-wider font-bold uppercase text-white block">
                    Interactive Sandbox Tutor
                  </span>
                  <span className="text-[9px] text-[#10B981] font-mono uppercase tracking-widest font-bold">
                    Grounded in paper context
                  </span>
                </div>
              </div>

              <div className="flex-1 min-h-0 p-4 sm:p-5 overflow-y-auto space-y-4 custom-scroll bg-[#090B0F]/45">
                <div className="flex gap-2.5 sm:gap-3">
                  <div className="w-7 h-7 rounded-lg bg-[#10B981]/10 border border-[#10B981]/25 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  </div>
                  <div className="p-3 sm:p-3.5 rounded-xl bg-[#16181D]/70 border border-border-custom max-w-[85%] text-xs sm:text-[13px] text-gray-300 leading-relaxed">
                    Hello! Ask follow-up questions about this paper's methodology, findings, equations, or limitations. Answers stay grounded in the document.
                  </div>
                </div>

                {chatMessages.map((msg, index) => {
                  const isUser = msg.role === "user";
                  return (
                    <div
                      key={index}
                      className={`flex gap-2.5 sm:gap-3 ${isUser ? "flex-row-reverse" : ""}`}
                    >
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isUser
                            ? "bg-[#38BDF8]/10 border border-[#38BDF8]/25"
                            : "bg-[#10B981]/10 border border-[#10B981]/25"
                        }`}
                      >
                        {isUser ? (
                          <User className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                        ) : (
                          <Bot className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                        )}
                      </div>
                      <div
                        className={`p-3 sm:p-3.5 rounded-xl max-w-[85%] text-xs sm:text-[13px] leading-relaxed border markdown-body min-w-0 ${
                          isUser
                            ? "bg-[#1E293B]/55 border-[#38BDF8]/20 text-white"
                            : "bg-[#16181D]/70 border-border-custom text-gray-300"
                        }`}
                      >
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    </div>
                  );
                })}

                {isSendingChat && (
                  <div className="flex gap-2.5 sm:gap-3">
                    <div className="w-7 h-7 rounded-lg bg-[#10B981]/10 border border-[#10B981]/25 flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                    </div>
                    <div className="p-3 rounded-xl bg-[#16181D]/50 border border-border-custom text-xs text-gray-400 font-mono flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#10B981]" aria-hidden="true" />
                      Reading paper context...
                    </div>
                  </div>
                )}

                {chatError && (
                  <div
                    role="alert"
                    className="p-3 bg-red-950/25 border border-red-900/40 rounded-lg text-xs text-red-200"
                  >
                    {chatError}
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {chatMessages.length === 0 && (
                <div className="px-4 py-2.5 border-t border-border-custom/50 bg-[#0C0F13]/50 flex flex-wrap gap-2 shrink-0">
                  {SUGGESTED_QUESTIONS.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSendChat(q)}
                      className="px-3 py-1.5 border border-[#2D3139] hover:border-[#10B981]/50 text-gray-300 hover:text-[#10B981] transition-colors text-[11px] rounded-lg cursor-pointer text-left"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendChat(chatInput);
                }}
                className="px-4 pt-3 safe-pb bg-[#0C0F13] border-t border-border-custom flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  aria-label="Ask follow-up question about this PDF"
                  placeholder="Ask about this research paper..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={isSendingChat}
                  className="flex-1 min-w-0 h-11 bg-[#16181D] border border-[#2D3139] rounded-lg px-3.5 text-sm text-white focus:outline-none focus:border-[#10B981]/60 placeholder:text-gray-500 disabled:opacity-50"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={isSendingChat || !chatInput.trim()}
                  className="h-11 w-11 bg-[#10B981] hover:bg-[#10B981]/90 disabled:opacity-40 disabled:pointer-events-none rounded-lg text-black transition-colors cursor-pointer flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
