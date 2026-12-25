import React, { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import MermaidDiagram from "./MermaidDiagram";
import {
  Play,
  Pause,
  AlertTriangle,
  CheckCircle,
  Volume2,
  ShieldAlert,
  Download,
  Calendar,
  ExternalLink,
  ChevronDown,
  Send,
  Bot,
  RefreshCw,
  FileText,
  MessageSquare,
  ShieldCheck,
  User,
} from "lucide-react";
import { ReportMetadata } from "../types";
import { getAccessToken } from "../lib/supabase";

interface ReportViewerProps {
  report: ReportMetadata;
  onMarkdownLoaded?: (markdown: string) => void;
}

export default function ReportViewer({
  report,
  onMarkdownLoaded,
}: ReportViewerProps) {
  const [activeTab, setActiveTab] = useState<
    "analysis" | "summary" | "tutor" | "sources"
  >("analysis");
  const [markdown, setMarkdown] = useState<string>("");
  const [isLoadingMarkdown, setIsLoadingMarkdown] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);

  // Chatbot states
  const [chatMessages, setChatMessages] = useState<
    { role: "user" | "model"; content: string }[]
  >([]);
  const [chatInput, setChatInput] = useState("");
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const useSynthRef = useRef<boolean>(false);
  const synthTextLengthRef = useRef<number>(0);

  // Close export dropdown on outside click or Escape
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const setupSpeechSynthesisFallback = () => {
    window.speechSynthesis.cancel();
    useSynthRef.current = true;

    const textToSpeak =
      report.speechText ||
      (report.briefingSummary
        ? report.briefingSummary
            .replace(/<br\s*\/?>/gi, " ")
            .replace(/[*_#`~]/g, "")
            .trim()
        : `Executive research summary for ${report.topic}.`);

    synthTextLengthRef.current = textToSpeak.length;
    const words = textToSpeak.split(/\s+/).filter(Boolean).length;
    const estimatedDuration = Math.max(5, Math.round(words / 2.5));
    setDuration(estimatedDuration);
    setCurrentTime(0);

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.rate = playbackSpeed;

    utterance.onboundary = (event) => {
      if (
        useSynthRef.current &&
        event.charIndex !== undefined &&
        synthTextLengthRef.current > 0
      ) {
        const progress = event.charIndex / synthTextLengthRef.current;
        setCurrentTime(progress * estimatedDuration);
      }
    };
    utterance.onend = () => {
      if (useSynthRef.current) {
        setIsPlaying(false);
        setCurrentTime(estimatedDuration);
      }
    };
    utterance.onerror = () => setIsPlaying(false);

    utteranceRef.current = utterance;
  };

  // Fetch report markdown on selection
  useEffect(() => {
    setIsLoadingMarkdown(true);
    setMarkdown("");
    setActiveTab("analysis");

    window.speechSynthesis.cancel();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    useSynthRef.current = false;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    if (report.markdownContent) {
      setMarkdown(report.markdownContent);
      setIsLoadingMarkdown(false);
      return;
    }

    let cancelled = false;
    getAccessToken().then((token) => {
      if (cancelled) return;
      fetch(`/api/reports/${report.id}/markdown`, {
        headers: { Authorization: `Bearer ${token || ""}` },
      })
        .then((res) => {
          if (!res.ok) throw new Error("Could not retrieve report.");
          return res.text();
        })
        .then((text) => {
          if (cancelled) return;
          setMarkdown(text);
          setIsLoadingMarkdown(false);
          onMarkdownLoaded?.(text);
        })
        .catch((err) => {
          if (cancelled) return;
          console.error(err);
          setMarkdown(
            `### Failed to load report body.\n\nCould not fetch technical content from server.`
          );
          setIsLoadingMarkdown(false);
        });
    });

    return () => {
      cancelled = true;
    };
  }, [report]);

  // Load tutor chat history
  useEffect(() => {
    setChatMessages([]);
    setChatError(null);
    let cancelled = false;
    if (report && report.id && !report.type) {
      getAccessToken().then((token) => {
        if (cancelled) return;
        fetch(`/api/research/chat-history/${report.id}`, {
          headers: { Authorization: `Bearer ${token || ""}` },
        })
          .then((res) => res.json())
          .then((data) => {
            if (!cancelled && data && data.messages) {
              setChatMessages(data.messages);
            }
          })
          .catch((err) => {
            console.error("Failed to load research chat history:", err);
          });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [report.id]);

  useEffect(() => {
    if (activeTab === "tutor") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages, activeTab]);

  const handleSendChat = async (messageText: string) => {
    if (!report || !messageText.trim() || isSendingChat) return;

    const userMsg = messageText.trim();
    setChatInput("");
    setChatMessages((prev) => [...prev, { role: "user", content: userMsg }]);
    setIsSendingChat(true);
    setChatError(null);

    try {
      const token = await getAccessToken();
      const res = await fetch("/api/research/tutor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token || ""}`,
        },
        body: JSON.stringify({
          reportId: report.id,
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

  const SUGGESTED_RESEARCH_QUESTIONS = [
    "Summarize the key architectural paradigms of this research.",
    "What are the main technical conclusions of this research?",
    "Detail any limitations or gaps identified in the references.",
    "Explain the takeaways for engineering applications simply.",
  ];

  // Live timer for Web Speech API fallback
  useEffect(() => {
    if (!isPlaying || !useSynthRef.current) return;
    let lastTick = performance.now();
    const interval = setInterval(() => {
      const now = performance.now();
      const deltaSec = ((now - lastTick) / 1000) * playbackSpeed;
      lastTick = now;

      setCurrentTime((prev) => {
        const next = prev + deltaSec;
        if (duration > 0 && next >= duration) {
          setIsPlaying(false);
          return duration;
        }
        return next;
      });
    }, 80);

    return () => clearInterval(interval);
  }, [isPlaying, playbackSpeed, duration]);

  // Audio playback management (signed Supabase URL -> proxy fallback -> Web Speech API)
  useEffect(() => {
    let cancelled = false;
    let activeAudio: HTMLAudioElement | null = null;
    let triedProxyFallback = false;

    const cleanupAudio = (audio: HTMLAudioElement) => {
      audio.pause();
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("durationchange", onDurationChange);
      audio.removeEventListener("canplay", onCanPlay);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };

    const updateDuration = () => {
      if (
        activeAudio &&
        activeAudio.duration &&
        isFinite(activeAudio.duration) &&
        activeAudio.duration > 0
      ) {
        setDuration(activeAudio.duration);
      }
    };
    const onTimeUpdate = () => {
      if (!useSynthRef.current && activeAudio) {
        setCurrentTime(activeAudio.currentTime);
        updateDuration();
      }
    };
    const onLoadedMetadata = () => {
      if (!useSynthRef.current) updateDuration();
    };
    const onCanPlay = () => {
      if (!useSynthRef.current) updateDuration();
    };
    const onDurationChange = () => {
      if (!useSynthRef.current) updateDuration();
    };
    const onEnded = () => {
      if (!useSynthRef.current && activeAudio) {
        setIsPlaying(false);
        if (
          activeAudio.duration &&
          isFinite(activeAudio.duration) &&
          activeAudio.duration > 0
        ) {
          setCurrentTime(activeAudio.duration);
        }
      }
    };
    const onPlay = () => {
      if (!useSynthRef.current) setIsPlaying(true);
    };
    const onPause = () => {
      if (!useSynthRef.current) setIsPlaying(false);
    };

    const mountAudio = (url: string) => {
      if (cancelled) return;
      if (activeAudio) cleanupAudio(activeAudio);
      const audio = new Audio(url);
      audio.preload = "auto";
      audio.playbackRate = playbackSpeed;
      audio.addEventListener("timeupdate", onTimeUpdate);
      audio.addEventListener("loadedmetadata", onLoadedMetadata);
      audio.addEventListener("durationchange", onDurationChange);
      audio.addEventListener("canplay", onCanPlay);
      audio.addEventListener("play", onPlay);
      audio.addEventListener("pause", onPause);
      audio.addEventListener("ended", onEnded);
      audio.addEventListener("error", onError);
      activeAudio = audio;
      audioRef.current = audio;
    };

    const onError = async (e: any) => {
      if (!triedProxyFallback && report.audioUrl) {
        triedProxyFallback = true;
        const token = await getAccessToken();
        if (!cancelled && token) {
          mountAudio(
            `/api/reports/${report.id}/audio?token=${encodeURIComponent(token)}`
          );
          return;
        }
      }
      console.warn(
        "Audio failed to load; using browser speech synthesis fallback.",
        e
      );
      audioRef.current = null;
      setupSpeechSynthesisFallback();
    };

    if (report.hasAudio) {
      useSynthRef.current = false;
      const textToSpeak =
        report.speechText ||
        (report.briefingSummary
          ? report.briefingSummary
              .replace(/<br\s*\/?>/gi, " ")
              .replace(/[*_#`~]/g, "")
              .trim()
          : `Executive research summary for ${report.topic}.`);
      const words = textToSpeak.split(/\s+/).filter(Boolean).length;
      setDuration(Math.max(10, Math.round(words / 2.5)));

      if (report.audioUrl) {
        mountAudio(report.audioUrl);
      } else {
        getAccessToken().then((token) => {
          if (cancelled || !token) return;
          triedProxyFallback = true;
          mountAudio(
            `/api/reports/${report.id}/audio?token=${encodeURIComponent(token)}`
          );
        });
      }

      return () => {
        cancelled = true;
        if (activeAudio) cleanupAudio(activeAudio);
      };
    } else {
      audioRef.current = null;
      setupSpeechSynthesisFallback();
    }
  }, [report]);

  useEffect(() => () => window.speechSynthesis.cancel(), []);

  useEffect(() => {
    if (useSynthRef.current) {
      if (utteranceRef.current) utteranceRef.current.rate = playbackSpeed;
    } else if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  const togglePlay = () => {
    if (useSynthRef.current) {
      if (isPlaying) {
        window.speechSynthesis.pause();
        setIsPlaying(false);
      } else {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        } else {
          window.speechSynthesis.cancel();
          if (utteranceRef.current) {
            utteranceRef.current.rate = playbackSpeed;
            window.speechSynthesis.speak(utteranceRef.current);
          }
        }
        setIsPlaying(true);
      }
    } else if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current.play().catch((err) => {
          console.warn("Audio play failed; using speech synthesis fallback.", err);
          useSynthRef.current = true;
          setupSpeechSynthesisFallback();
          if (utteranceRef.current) {
            utteranceRef.current.rate = playbackSpeed;
            window.speechSynthesis.speak(utteranceRef.current);
          }
        });
        setIsPlaying(true);
      }
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressRef.current || !duration || !isFinite(duration) || duration <= 0)
      return;
    const rect = progressRef.current.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const percentage = clickX / rect.width;
    const newTime = percentage * duration;
    setCurrentTime(newTime);

    if (useSynthRef.current) {
      const textToSpeak =
        report.speechText ||
        (report.briefingSummary
          ? report.briefingSummary
              .replace(/<br\s*\/?>/gi, " ")
              .replace(/[*_#`~]/g, "")
              .trim()
          : `Executive research summary for ${report.topic}.`);
      const targetChar = Math.min(
        textToSpeak.length - 1,
        Math.max(0, Math.floor(percentage * textToSpeak.length))
      );
      const spaceIdx = textToSpeak.indexOf(" ", targetChar);
      const startOffset =
        spaceIdx !== -1 && spaceIdx < targetChar + 25 ? spaceIdx + 1 : targetChar;
      const remainingText = textToSpeak.substring(startOffset);

      window.speechSynthesis.cancel();
      const newUtterance = new SpeechSynthesisUtterance(remainingText);
      newUtterance.rate = playbackSpeed;
      newUtterance.onboundary = (event) => {
        if (
          useSynthRef.current &&
          event.charIndex !== undefined &&
          textToSpeak.length > 0
        ) {
          const progress = (startOffset + event.charIndex) / textToSpeak.length;
          setCurrentTime(progress * duration);
        }
      };
      newUtterance.onend = () => {
        if (useSynthRef.current) {
          setIsPlaying(false);
          setCurrentTime(duration);
        }
      };
      newUtterance.onerror = () => setIsPlaying(false);

      utteranceRef.current = newUtterance;
      if (isPlaying) window.speechSynthesis.speak(newUtterance);
    } else if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
  };

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const element = document.createElement("a");
    const file = new Blob([content], { type: mime });
    const url = URL.createObjectURL(file);
    element.href = url;
    element.download = filename;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    URL.revokeObjectURL(url);
  };

  const safeSlug = report.topic.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const downloadSummaryTxt = () => {
    const summaryText = (
      report.briefingSummary || `Executive Summary Brief for: ${report.topic}`
    ).replace(/<br\s*\/?>/gi, "\r\n\r\n");
    triggerDownload(
      summaryText,
      `${safeSlug}_executive_summary.txt`,
      "text/plain;charset=utf-8"
    );
  };

  const handleExport = (format: "md" | "txt") => {
    setIsDropdownOpen(false);
    if (activeTab === "analysis") {
      triggerDownload(
        markdown || "",
        `${safeSlug}_analysis.${format}`,
        format === "md"
          ? "text/markdown;charset=utf-8"
          : "text/plain;charset=utf-8"
      );
    } else {
      const summaryText = (
        report.briefingSummary || `Executive Summary Brief for: ${report.topic}`
      ).replace(/<br\s*\/?>/gi, format === "md" ? "\n\n" : "\r\n\r\n");
      triggerDownload(
        summaryText,
        `${safeSlug}_executive_summary.${format}`,
        format === "md"
          ? "text/markdown;charset=utf-8"
          : "text/plain;charset=utf-8"
      );
    }
  };

  const formatTime = (secs: number) => {
    if (!secs || !isFinite(secs) || isNaN(secs) || secs < 0) return "0:00";
    const mins = Math.floor(secs / 60);
    const remainingSecs = Math.floor(secs % 60);
    return `${mins}:${remainingSecs < 10 ? "0" : ""}${remainingSecs}`;
  };

  const sourceCount =
    (report.filteredResearch?.length || 0) +
    (report.removedSources?.length || 0);

  const sourcesContent = (
    <div className="flex flex-col gap-5">
      <div>
        <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-orange-400 flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 text-orange-500 shrink-0" aria-hidden="true" />
          Source Credibility Audit
        </h3>
        <p className="text-xs text-gray-400 mt-1 leading-relaxed">
          Candidate sources evaluated during the research cycle.
        </p>
      </div>

      {/* Approved */}
      <div className="space-y-2.5">
        <div className="text-[10px] font-mono text-emerald-400 font-bold border-b border-[#2D3139] pb-2 flex items-center gap-1.5">
          <CheckCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          VETTED SOURCES ({report.filteredResearch?.length || 0})
        </div>
        {report.filteredResearch && report.filteredResearch.length > 0 ? (
          report.filteredResearch.map((src, i) => (
            <div
              key={i}
              className="p-3 rounded-lg bg-[#16181D]/50 border border-emerald-900/35 hover:border-emerald-700/50 transition-colors flex items-start justify-between gap-2.5"
            >
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-emerald-400 line-clamp-2">
                  {src.title}
                </div>
                <div className="text-[10px] text-gray-400 font-mono mt-0.5 truncate">
                  {src.url}
                </div>
              </div>
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open source: ${src.title}`}
                className="p-2 rounded-lg hover:bg-emerald-900/40 text-[#38BDF8] transition-colors shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          ))
        ) : (
          <div className="text-xs text-gray-500 italic font-mono">
            No vetted sources recorded.
          </div>
        )}
      </div>

      {/* Removed */}
      <div className="space-y-2.5 pt-1">
        <div className="text-[10px] font-mono text-orange-400 font-bold border-b border-[#2D3139] pb-2 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          REMOVED SOURCES ({report.removedSources?.length || 0})
        </div>
        {report.removedSources && report.removedSources.length > 0 ? (
          report.removedSources.map((src, i) => (
            <div
              key={i}
              className="p-3.5 rounded-lg bg-red-950/15 border border-red-900/25 flex flex-col gap-1.5"
            >
              <div className="text-xs font-semibold text-red-400 line-clamp-2">
                {src.title}
              </div>
              <div className="text-[10px] text-gray-500 font-mono truncate">
                {src.url}
              </div>
              <div className="text-xs border-l-2 border-red-500/40 pl-2.5 text-gray-300 leading-relaxed">
                <span className="font-mono font-bold text-red-400 mr-1 text-[10px]">
                  REASON:
                </span>
                {src.reason}
              </div>
            </div>
          ))
        ) : (
          <div className="text-xs text-gray-500 italic font-mono">
            No discarded references.
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full bg-bg-custom text-gray-200 overflow-hidden">
      {/* 1. HEADER */}
      <div className="px-4 py-4 sm:px-6 sm:py-5 border-b border-border-custom bg-[#0C0F13]/85 backdrop-blur flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#38BDF8] bg-[#38BDF8]/10 px-2.5 py-1 rounded border border-[#38BDF8]/25 inline-block">
            Verified Research Report
          </span>
          <h1 className="text-[clamp(1.3rem,1.05rem+1.2vw,1.9rem)] font-serif-editorial font-bold text-white mt-2 tracking-tight leading-snug">
            {report.topic}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400 font-mono mt-1.5 tabular-nums">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-gray-500" aria-hidden="true" />
              {new Date(report.timestamp).toLocaleString()}
            </span>
            <span className="text-[#38BDF8] truncate">{report.id}</span>
          </div>
        </div>

        {/* Export Dropdown */}
        <div className="relative shrink-0 self-start sm:self-center" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsDropdownOpen((v) => !v)}
            aria-expanded={isDropdownOpen}
            className="min-h-[40px] flex items-center gap-2 px-3.5 py-2 text-[11px] font-mono font-bold text-white rounded-lg bg-[#16181D] hover:bg-[#202328] border border-border-custom hover:border-gray-500 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
            EXPORT {activeTab === "analysis" ? "REPORT" : "SUMMARY"}
            <ChevronDown className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
          </button>

          {isDropdownOpen && (
            <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-48 max-w-[calc(100vw-2rem)] rounded-lg bg-[#16181D] border border-border-custom shadow-xl z-50 overflow-hidden font-mono text-xs">
              <div className="px-3 py-2 text-[10px] font-bold text-gray-500 uppercase tracking-wider border-b border-border-custom bg-[#0C0F13]/50">
                Select Format
              </div>
              <button
                type="button"
                onClick={() => handleExport("md")}
                className="w-full text-left px-4 py-2.5 text-gray-200 hover:bg-[#1E293B] hover:text-white transition-colors cursor-pointer flex items-center justify-between"
              >
                <span>Markdown File</span>
                <span className="text-[10px] text-[#38BDF8] font-bold bg-[#38BDF8]/10 px-1.5 py-0.5 rounded">
                  .md
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleExport("txt")}
                className="w-full text-left px-4 py-2.5 text-gray-200 hover:bg-[#1E293B] hover:text-white transition-colors cursor-pointer flex items-center justify-between"
              >
                <span>Plain Text File</span>
                <span className="text-[10px] text-gray-400 font-bold bg-gray-400/10 px-1.5 py-0.5 rounded">
                  .txt
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. RESPONSIVE AUDIO PLAYER BAR */}
      {(report.hasAudio || report.briefingSummary) && (
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-[#16181D] border-b border-border-custom flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 lg:gap-5 shrink-0">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause audio briefing" : "Play audio briefing"}
              className="w-11 h-11 rounded-full bg-[#38BDF8] hover:bg-[#58cbfd] text-black shadow-lg shadow-cyan-500/20 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              id="audio-play-button"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-black" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 fill-black ml-0.5" aria-hidden="true" />
              )}
            </button>
            <div className="min-w-0">
              <div className="text-xs font-mono font-bold text-[#38BDF8] flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Audio Briefing
              </div>
              <div className="text-[10px] text-gray-400 font-mono mt-0.5 truncate">
                {report.hasAudio ? "Gemini TTS (WAV)" : "Browser Speech Fallback"}
              </div>
            </div>
          </div>

          {/* Seek Timeline */}
          <div className="flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3">
            <span className="text-[10px] font-mono text-gray-400 tabular-nums shrink-0">
              {formatTime(currentTime)}
            </span>
            <div
              ref={progressRef}
              onClick={handleSeek}
              role="slider"
              aria-label="Audio playback position"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration || 0)}
              aria-valuenow={Math.round(currentTime)}
              className="relative h-2 flex-1 rounded-full bg-[#2D3139] cursor-pointer overflow-hidden"
              id="audio-seek-progress"
            >
              <div
                className="absolute inset-y-0 left-0 bg-[#38BDF8] rounded-full transition-all duration-75"
                style={{
                  width: `${
                    duration && isFinite(duration) && duration > 0
                      ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
            <span className="text-[10px] font-mono text-gray-400 tabular-nums shrink-0">
              {formatTime(duration || 0)}
            </span>
            <span className="hidden sm:inline-block text-[10px] font-mono text-cyan-300 font-bold bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-800/35 tabular-nums whitespace-nowrap">
              -{formatTime(Math.max(0, (duration || 0) - currentTime))}
            </span>
          </div>

          {/* Speed Pills */}
          <div className="flex items-center flex-wrap gap-1 bg-[#0D0F13] px-2 py-1 rounded-lg border border-border-custom self-start lg:self-auto shrink-0">
            <span className="text-[10px] font-mono text-gray-500 uppercase font-bold mr-1">
              Speed
            </span>
            {[0.75, 1.0, 1.25, 1.5, 2.0].map((speed) => (
              <button
                key={speed}
                type="button"
                onClick={() => setPlaybackSpeed(speed)}
                className={`px-2 py-1 text-[10px] font-mono font-bold rounded cursor-pointer transition-colors tabular-nums ${
                  playbackSpeed === speed
                    ? "bg-[#38BDF8] text-black"
                    : "text-gray-400 hover:text-white hover:bg-white/5"
                }`}
                id={`playback-speed-${speed}`}
              >
                {speed}x
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. MAIN CONTENT GRID (stacked tabs on mobile/tablet, 8/4 split on lg+) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left / Primary Column */}
        <div className="lg:col-span-8 flex flex-col min-h-0 h-full lg:border-r border-[#2D3139] bg-[#0A0B0E] overflow-hidden">
          {/* Single-row scrollable Tablist */}
          <div
            role="tablist"
            aria-label="Report views"
            className="tab-scroller bg-[#0D0F13] px-2 sm:px-5 border-b border-border-custom gap-1 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "analysis"}
              onClick={() => setActiveTab("analysis")}
              className={`px-3.5 sm:px-4 py-3 text-[11px] font-mono tracking-wider font-bold uppercase whitespace-nowrap cursor-pointer flex items-center gap-1.5 transition-colors ${
                activeTab === "analysis"
                  ? "text-white"
                  : "text-gray-500 hover:text-gray-300"
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              Report
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "summary"}
              onClick={() => setActiveTab("summary")}
              className={`px-3.5 sm:px-4 py-3 text-[11px] font-mono tracking-wider font-bold uppercase whitespace-nowrap cursor-pointer flex items-center gap-1.5 transition-colors ${
                activeTab === "summary"
                  ? "text-white"
                  : "text-gray-500 hover:text-gray-300"
              }`}
            >
              <Volume2 className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              Summary
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "tutor"}
              onClick={() => setActiveTab("tutor")}
              className={`px-3.5 sm:px-4 py-3 text-[11px] font-mono tracking-wider font-bold uppercase whitespace-nowrap cursor-pointer flex items-center gap-1.5 transition-colors ${
                activeTab === "tutor"
                  ? "text-white"
                  : "text-gray-500 hover:text-gray-300"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              Tutor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "sources"}
              onClick={() => setActiveTab("sources")}
              className={`lg:hidden px-3.5 sm:px-4 py-3 text-[11px] font-mono tracking-wider font-bold uppercase whitespace-nowrap cursor-pointer flex items-center gap-1.5 transition-colors ${
                activeTab === "sources"
                  ? "text-white"
                  : "text-gray-500 hover:text-gray-300"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Sources ({sourceCount})
            </button>
          </div>

          {/* Active Tab Panel */}
          {activeTab === "tutor" ? (
            <div
              role="tabpanel"
              className="flex-1 min-h-0 flex flex-col bg-bg-custom overflow-hidden"
            >
              <div className="p-3.5 sm:p-4 mx-4 mt-4 sm:mx-6 bg-[#16181D]/45 border border-border-custom/60 rounded-xl flex items-start gap-3 shrink-0">
                <Bot className="w-5 h-5 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="text-xs font-semibold text-white">
                    Argus Research Tutor
                  </h2>
                  <p className="text-[11px] text-gray-400 mt-0.5 leading-relaxed">
                    Ask follow-up questions grounded in this report and executive summary.
                  </p>
                </div>
              </div>

              <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto space-y-4 custom-scroll">
                <div className="flex gap-2.5 sm:gap-3">
                  <div className="w-7 h-7 rounded-lg bg-[#38BDF8]/10 border border-[#38BDF8]/25 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                  </div>
                  <div className="p-3 sm:p-3.5 rounded-xl bg-[#16181D]/70 border border-border-custom max-w-[85%] text-xs sm:text-[13px] text-gray-300 leading-relaxed">
                    Hello! Ask me about the methodology, findings, architecture, or open questions in this research report.
                  </div>
                </div>

                {chatMessages.map((msg, index) => {
                  const isUser = msg.role === "user";
                  return (
                    <div
                      key={index}
                      className={`flex gap-2.5 sm:gap-3 ${isUser ? "flex-row-reverse" : ""}`}
                    >
                      <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[#38BDF8]/10 border border-[#38BDF8]/25">
                        {isUser ? (
                          <User className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                        ) : (
                          <Bot className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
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
                    <div className="w-7 h-7 rounded-lg bg-[#38BDF8]/10 border border-[#38BDF8]/25 flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                    </div>
                    <div className="p-3 rounded-xl bg-[#16181D]/50 border border-border-custom text-xs text-gray-400 font-mono flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" aria-hidden="true" />
                      Reading research context...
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
                <div className="px-4 sm:px-6 py-2.5 border-t border-border-custom/50 bg-[#0C0F13]/50 flex flex-wrap gap-2 shrink-0">
                  {SUGGESTED_RESEARCH_QUESTIONS.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSendChat(q)}
                      className="px-3 py-1.5 border border-[#2D3139] hover:border-[#38BDF8]/50 text-gray-300 hover:text-[#38BDF8] transition-colors text-[11px] rounded-lg cursor-pointer text-left"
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
                className="px-4 sm:px-6 pt-3 safe-pb bg-[#0C0F13] border-t border-border-custom flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  aria-label="Ask follow-up question about this research"
                  placeholder="Ask follow-up questions..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={isSendingChat}
                  className="flex-1 min-w-0 h-11 bg-[#16181D] border border-[#2D3139] rounded-lg px-3.5 text-sm text-white focus:outline-none focus:border-[#38BDF8]/60 placeholder:text-gray-500 disabled:opacity-50"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={isSendingChat || !chatInput.trim()}
                  className="h-11 w-11 bg-[#38BDF8] hover:bg-[#58cbfd] disabled:opacity-40 disabled:pointer-events-none rounded-lg text-black transition-colors cursor-pointer flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          ) : (
            <div
              role="tabpanel"
              className="flex-1 min-h-0 p-5 sm:p-7 md:p-10 overflow-y-auto custom-scroll"
            >
              {isLoadingMarkdown ? (
                <div className="space-y-4 animate-pulse">
                  <div className="h-6 w-3/4 bg-[#16181D] rounded" />
                  <div className="h-4 w-1/2 bg-[#16181D] rounded" />
                  <div className="space-y-2 pt-4">
                    <div className="h-4 bg-[#16181D] rounded" />
                    <div className="h-4 bg-[#16181D] rounded" />
                    <div className="h-4 bg-[#16181D] rounded w-5/6" />
                  </div>
                </div>
              ) : activeTab === "analysis" ? (
                <div className="max-w-4xl leading-relaxed text-gray-300 font-sans selection:bg-[#38BDF8]/20 selection:text-white markdown-body">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ node, ...props }) => (
                        <h2
                          className="font-serif-editorial text-2xl sm:text-3xl text-white font-bold tracking-tight mb-5 mt-2 border-b border-border-custom pb-2.5"
                          {...props}
                        />
                      ),
                      h2: ({ node, ...props }) => (
                        <h3
                          className="font-serif-editorial text-xl sm:text-2xl text-white font-semibold tracking-tight mt-9 mb-4 border-b border-border-custom pb-2"
                          {...props}
                        />
                      ),
                      h3: ({ node, ...props }) => (
                        <h4
                          className="font-sans font-semibold text-base sm:text-lg text-[#7DD3FC] mt-6 mb-2.5 flex items-center gap-2"
                          {...props}
                        />
                      ),
                      h4: ({ node, ...props }) => (
                        <h5
                          className="font-mono text-xs uppercase tracking-wider text-gray-300 font-bold mt-5 mb-2"
                          {...props}
                        />
                      ),
                      p: ({ node, ...props }) => (
                        <p
                          className="text-gray-300 text-sm sm:text-[15px] mb-4 leading-relaxed"
                          {...props}
                        />
                      ),
                      strong: ({ node, ...props }) => (
                        <strong className="text-white font-semibold" {...props} />
                      ),
                      a: ({ node, ...props }) => (
                        <a
                          className="text-[#38BDF8] hover:underline"
                          target="_blank"
                          rel="noopener noreferrer"
                          {...props}
                        />
                      ),
                      ul: ({ node, ...props }) => (
                        <ul className="mb-4 space-y-1.5 pl-5 list-disc marker:text-[#38BDF8]" {...props} />
                      ),
                      ol: ({ node, ...props }) => (
                        <ol className="mb-4 space-y-2 pl-5 list-decimal marker:text-[#38BDF8] marker:font-mono" {...props} />
                      ),
                      li: ({ node, ...props }) => (
                        <li
                          className="text-sm sm:text-[14.5px] text-gray-300 leading-relaxed pl-1"
                          {...props}
                        />
                      ),
                      hr: () => <hr className="my-8 border-border-custom" />,
                      blockquote: ({ node, ...props }) => (
                        <blockquote
                          className="my-5 pl-4 py-2.5 border-l-2 border-[#38BDF8]/60 bg-[#16181D]/55 rounded-r-lg text-gray-300 text-sm"
                          {...props}
                        />
                      ),
                      table: ({ node, ...props }) => (
                        <div
                          tabIndex={0}
                          role="region"
                          aria-label="Research comparison table"
                          className="report-table-wrapper custom-scroll"
                        >
                          <table {...props} />
                        </div>
                      ),
                      pre: ({ node, children, ...props }) => {
                        const childEl = React.Children.toArray(children).find(
                          (c): c is React.ReactElement<any> =>
                            React.isValidElement(c)
                        );
                        const className: string = childEl?.props?.className || "";
                        const match = /language-([^\s]+)/.exec(className);
                        const lang = match?.[1]?.toLowerCase() || "";
                        const rawText = String(childEl?.props?.children ?? "").replace(
                          /\n$/,
                          ""
                        );

                        if (lang === "mermaid") {
                          return <MermaidDiagram chart={rawText} />;
                        }

                        return (
                          <div className="my-5 rounded-xl border border-border-custom bg-[#0D0F13] overflow-hidden">
                            {lang && (
                              <div className="px-3.5 py-1.5 bg-[#16181D] border-b border-border-custom text-[10px] font-mono font-bold uppercase tracking-wider text-gray-400">
                                {lang}
                              </div>
                            )}
                            <pre
                              className="!m-0 !border-0 !rounded-none !bg-transparent p-4 overflow-x-auto custom-scroll text-xs sm:text-[13px] font-mono text-gray-200 leading-relaxed"
                              {...props}
                            >
                              {children}
                            </pre>
                          </div>
                        );
                      },
                    }}
                  >
                    {markdown}
                  </ReactMarkdown>
                </div>
              ) : activeTab === "summary" ? (
                <div className="max-w-3xl leading-relaxed text-gray-300 font-sans selection:bg-[#38BDF8]/20 selection:text-white markdown-body">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-5 border-b border-border-custom">
                    <h2 className="font-serif-editorial text-2xl sm:text-3xl text-white font-bold tracking-tight">
                      Executive Summary
                    </h2>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#38BDF8] bg-[#38BDF8]/10 px-2.5 py-1 rounded border border-[#38BDF8]/25">
                      60-Second Research Brief
                    </span>
                  </div>

                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ node, ...props }) => (
                        <h3
                          className="font-serif-editorial text-xl sm:text-2xl text-white font-bold tracking-tight mt-6 mb-3 border-b border-border-custom pb-2"
                          {...props}
                        />
                      ),
                      h2: ({ node, ...props }) => (
                        <h3
                          className="font-mono text-[11px] uppercase tracking-widest text-[#38BDF8] font-bold mt-7 mb-3 border-l-2 border-[#38BDF8] pl-3"
                          {...props}
                        />
                      ),
                      h3: ({ node, ...props }) => (
                        <h4
                          className="font-mono text-[11px] uppercase tracking-wider text-cyan-300 font-bold mt-5 mb-2 border-l-2 border-cyan-500/50 pl-2.5"
                          {...props}
                        />
                      ),
                      p: ({ node, ...props }) => (
                        <p
                          className="text-gray-200/90 text-sm sm:text-[15px] mb-3.5 leading-relaxed"
                          {...props}
                        />
                      ),
                      ul: ({ node, ...props }) => (
                        <ul
                          className="space-y-2.5 mb-4 list-none pl-0"
                          {...props}
                        />
                      ),
                      ol: ({ node, ...props }) => (
                        <ol
                          className="space-y-2.5 mb-4 list-decimal pl-5 text-gray-200/90 text-sm sm:text-[15px]"
                          {...props}
                        />
                      ),
                      li: ({ node, ...props }) => (
                        <li
                          className="text-sm sm:text-[14.5px] text-gray-200/90 leading-relaxed pl-3 border-l border-[#2D3139] hover:border-[#38BDF8]/60 transition-colors"
                          {...props}
                        />
                      ),
                      strong: ({ node, ...props }) => (
                        <strong className="text-white font-semibold" {...props} />
                      ),
                      a: ({ node, ...props }) => (
                        <a
                          className="text-[#38BDF8] hover:underline"
                          target="_blank"
                          rel="noopener noreferrer"
                          {...props}
                        />
                      ),
                      blockquote: ({ node, ...props }) => (
                        <blockquote
                          className="my-4 pl-4 py-2 border-l-2 border-[#38BDF8]/60 bg-[#16181D]/50 rounded-r-lg text-gray-300 italic text-sm"
                          {...props}
                        />
                      ),
                    }}
                  >
                    {report.briefingSummary
                      ? report.briefingSummary.replace(/<br\s*\/?>/gi, "\n\n")
                      : `Executive research summary for: "${report.topic}".`}
                  </ReactMarkdown>

                  {report.briefingSummary && (
                    <div className="mt-8 pt-6 border-t border-border-custom/50 flex flex-wrap gap-3 items-center">
                      <button
                        type="button"
                        onClick={togglePlay}
                        className="min-h-[42px] px-4 py-2 border border-border-custom text-[11px] font-mono tracking-wider font-bold text-[#38BDF8] hover:bg-[#16181D] rounded-lg transition-colors cursor-pointer flex items-center gap-2"
                      >
                        {isPlaying ? (
                          <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {isPlaying ? "PAUSE AUDIO" : "PLAY AUDIO"}
                      </button>
                      <button
                        type="button"
                        onClick={downloadSummaryTxt}
                        className="min-h-[42px] px-4 py-2 bg-[#16181D] hover:bg-[#202328] border border-border-custom text-[11px] font-mono tracking-wider font-bold text-white rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                        DOWNLOAD SUMMARY (.TXT)
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                sourcesContent
              )}
            </div>
          )}
        </div>

        {/* Right Column: Sources Audit Panel (desktop lg+) */}
        <aside className="hidden lg:block lg:col-span-4 min-h-0 h-full p-6 bg-[#0D0F13] overflow-y-auto custom-scroll">
          {sourcesContent}
        </aside>
      </div>
    </div>
  );
}
