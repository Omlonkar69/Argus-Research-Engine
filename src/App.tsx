import React, { useState, useEffect, useRef } from "react";
import {
  Terminal,
  Search,
  Sparkles,
  ShieldAlert,
  Bot,
  Network,
  PenTool,
  XOctagon,
  FolderGit2,
  Flame,
  ArrowRight,
  RefreshCw,
  Clock,
  CheckCircle2,
  X,
  AlertTriangle,
  Menu,
  FileText,
  LogOut,
} from "lucide-react";
import { ReportMetadata } from "./types";
import ReportViewer from "./components/ReportViewer";
import {
  getSupabaseClient,
  getAccessToken,
  mapSupabaseUser,
  type ArgusUser,
} from "./lib/supabase";
import AuthPage from "./components/AuthPage";
import PdfAnalyst from "./components/PdfAnalyst";

const AGENT_SEQUENCE = [
  { key: "Orchestrator", number: "01", label: "Trigger", icon: Network },
  { key: "Researcher", number: "02", label: "Research", icon: Search },
  { key: "Critic", number: "03", label: "Critic", icon: ShieldAlert },
  { key: "Writer", number: "04", label: "Writer", icon: PenTool },
  { key: "Audio Engine", number: "05", label: "Voice", icon: Sparkles },
];

export default function App() {
  const [reports, setReports] = useState<ReportMetadata[]>([]);
  const [activeReport, setActiveReport] = useState<ReportMetadata | null>(null);
  const [activeView, setActiveView] = useState<"research" | "pdf">("research");

  // Auth state tracking
  const [user, setUser] = useState<ArgusUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const hasRestoredLastReportRef = useRef<string | null>(null);

  // Searching / Research Core States
  const [searchTopic, setSearchTopic] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Streaming Stats
  const [timelineLogs, setTimelineLogs] = useState<
    { id: string; agent: string; message: string; timestamp: string }[]
  >([]);
  const [activeAgent, setActiveAgent] = useState("Orchestrator");
  const [activeStep, setActiveStep] = useState("Bootstrapping");
  const [progressMessage, setProgressMessage] = useState(
    "Preparing state network interfaces..."
  );
  const [rawVettedLinks, setRawVettedLinks] = useState<
    { title: string; url: string }[]
  >([]);
  const [approvedLinks, setApprovedLinks] = useState<
    { title: string; url: string }[]
  >([]);
  const [removedLinks, setRemovedLinks] = useState<
    { title: string; url: string; reason: string }[]
  >([]);
  const [criticAuditedCounts, setCriticAuditedCounts] = useState({
    approved: 0,
    removed: 0,
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [streamPanel, setStreamPanel] = useState<"logs" | "sources">("logs");

  const [suggestedTopics, setSuggestedTopics] = useState<string[]>([
    "Quantum Computing Shor Algorithm Decryption Paradigms",
    "CRISPR Prime Editing vs Base Editing Dual Comparison",
    "Next-Gen Solid-State Lithium Battery Electrolytes",
    "Llama 3 Attention Layers Keys-Values Cache Mechanics",
  ]);

  useEffect(() => {
    fetch("/api/research/suggested-topics")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          const shuffled = [...data].sort(() => 0.5 - Math.random());
          setSuggestedTopics(shuffled.slice(0, 4));
        }
      })
      .catch((err) => {
        console.error("Failed to load suggested topics:", err);
      });
  }, []);

  const terminalEndRef = useRef<HTMLDivElement | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Sync Supabase Auth State (persists across reloads & devices)
  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    const syncSession = async (supabase: any, session: any) => {
      if (!active) return;
      if (!session?.user) {
        hasRestoredLastReportRef.current = null;
        setUser(null);
        setActiveView("research");
        setActiveReport(null);
        setReports([]);
        setIsAuthLoading(false);
        return;
      }

      // Respect verified AAL2 MFA if enrolled elsewhere on the account
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        setUser(null);
        setIsAuthLoading(false);
        return;
      }

      setUser(mapSupabaseUser(session.user));
      setIsAuthLoading(false);
    };

    getSupabaseClient()
      .then(async (supabase) => {
        if (!active) return;
        const { data } = await supabase.auth.getSession();
        await syncSession(supabase, data.session);

        const listener = supabase.auth.onAuthStateChange((_event, session) => {
          syncSession(supabase, session);
        });
        subscription = listener.data.subscription;
      })
      .catch((err) => {
        console.error("Supabase initialization error:", err);
        if (active) setIsAuthLoading(false);
      });

    return () => {
      active = false;
      subscription?.unsubscribe();
      eventSourceRef.current?.close();
    };
  }, []);

  // Fetch Reports from Supabase backend and auto-restore last active report
  useEffect(() => {
    if (!user) {
      setReports([]);
      return;
    }
    const shouldRestore = hasRestoredLastReportRef.current !== user.uid;
    fetchReports(shouldRestore);
  }, [user?.uid]);

  // Close mobile sidebar on Escape
  useEffect(() => {
    if (!isSidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsSidebarOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSidebarOpen]);

  // Auto-scroll terminal logs
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [timelineLogs]);

  const persistLastActiveReport = async (reportId: string | null) => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      await fetch("/api/user/last-report", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reportId }),
      });
    } catch (err) {
      console.warn("Could not persist last active report:", err);
    }
  };

  const fetchReports = async (restoreLastActive = false) => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch("/api/reports", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch reports: ${res.status}`);
      }
      const payload = await res.json();
      const list: ReportMetadata[] = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.reports)
          ? payload.reports
          : [];
      const lastActiveReportId: string | null = Array.isArray(payload)
        ? null
        : payload?.lastActiveReportId || null;

      setReports(list);

      if (restoreLastActive && user?.uid && list.length > 0) {
        hasRestoredLastReportRef.current = user.uid;
        const target =
          (lastActiveReportId &&
            list.find((r) => r.id === lastActiveReportId)) ||
          list[0];
        if (target) {
          setActiveReport(target);
          setActiveView(target.type === "pdf_analysis" ? "pdf" : "research");
        }
      }
    } catch (err) {
      console.error("Could not fetch reports list:", err);
    }
  };

  const handleLaunchResearch = async (topicText: string) => {
    if (!topicText.trim()) return;

    eventSourceRef.current?.close();
    setSearchError(null);
    setTimelineLogs([]);
    setRawVettedLinks([]);
    setApprovedLinks([]);
    setRemovedLinks([]);
    setCriticAuditedCounts({ approved: 0, removed: 0 });
    setActiveAgent("Orchestrator");
    setActiveStep("Activation");
    setProgressMessage("Spawning processes...");
    setStreamPanel("logs");
    setIsSearching(true);
    setActiveReport(null);

    const token = await getAccessToken();
    const eventSource = new EventSource(
      `/api/research/stream?topic=${encodeURIComponent(topicText)}&token=${encodeURIComponent(token || "")}`
    );
    eventSourceRef.current = eventSource;

    eventSource.addEventListener("log", (e: any) => {
      try {
        const data = JSON.parse(e.data);
        setTimelineLogs((prev) => [
          ...prev,
          {
            id: Math.random().toString(),
            agent: data.agent || "Orchestrator",
            message: data.message || "",
            timestamp: new Date().toLocaleTimeString(),
          },
        ]);
      } catch (err) {
        console.error("Could not parse stream event:", err);
      }
    });

    eventSource.addEventListener("state", (e: any) => {
      try {
        const data = JSON.parse(e.data);
        setActiveAgent(data.agent || "Orchestrator");
        setActiveStep(data.step || "");
        setProgressMessage(data.message || "");
      } catch (err) {
        console.error(err);
      }
    });

    eventSource.addEventListener("raw_research", (e: any) => {
      try {
        const data = JSON.parse(e.data);
        setRawVettedLinks(data || []);
      } catch (err) {
        console.error(err);
      }
    });

    eventSource.addEventListener("critic_review", (e: any) => {
      try {
        const data = JSON.parse(e.data);
        setCriticAuditedCounts({
          approved: data.filteredResearch?.length || 0,
          removed: data.removedSources?.length || 0,
        });
        setApprovedLinks(data.filteredResearch || []);
        setRemovedLinks(data.removedSources || []);
      } catch (err) {
        console.error(err);
      }
    });

    eventSource.addEventListener("complete", (e: any) => {
      try {
        const data = JSON.parse(e.data);
        eventSource.close();
        eventSourceRef.current = null;
        setIsSearching(false);

        setActiveReport(data);
        setReports((prev) => {
          const filtered = prev.filter((r) => r.id !== data.id);
          return [data, ...filtered];
        });
        persistLastActiveReport(data.id);
        fetchReports(false);
      } catch (err) {
        console.error(err);
      }
    });

    eventSource.addEventListener("error", (e: any) => {
      try {
        const data = JSON.parse(e.data);
        setSearchError(data.message || "An orchestration fault occurred.");
      } catch {
        setSearchError("An unexpected system exception occurred.");
      } finally {
        eventSource.close();
        eventSourceRef.current = null;
        setIsSearching(false);
      }
    });

    eventSource.onerror = (err) => {
      console.error("EventSource failed:", err);
      setSearchError(
        "Lost gateway connection. Please verify the server is running and try again."
      );
      eventSource.close();
      eventSourceRef.current = null;
      setIsSearching(false);
    };
  };

  if (isAuthLoading) {
    return (
      <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#090B0F] text-gray-200 px-4">
        <div className="flex flex-col items-center gap-4">
          <RefreshCw className="w-8 h-8 text-[#38BDF8] animate-spin" aria-hidden="true" />
          <span className="text-xs font-mono uppercase tracking-widest text-[#38BDF8] font-bold">
            Loading Workspace...
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthSuccess={(u) => setUser(u)} />;
  }

  const userInitials = (user.displayName || user.email || "US")
    .trim()
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-[100dvh] w-full bg-bg-custom text-gray-200 overflow-hidden font-sans">
      {/* 1. LEFT SIDEBAR DRAWER / DESKTOP RAIL */}
      <aside
        aria-label="Research Workspace Navigation"
        className={`fixed inset-y-0 left-0 w-[min(20rem,86vw)] lg:w-72 xl:w-80 border-r border-border-custom bg-[#090B0F] flex flex-col shrink-0 h-full z-50 transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          isSidebarOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
        }`}
      >
        {/* Logo Header */}
        <div className="p-5 sm:p-6 safe-pt border-b border-border-custom flex flex-col gap-2.5 shrink-0">
          <div className="font-serif-editorial font-bold text-2xl tracking-tight text-white flex items-center justify-between gap-2">
            <span className="leading-none">
              Argus{" "}
              <span className="font-sans font-normal text-[11px] text-[#94A3B8] block mt-1 tracking-wide">
                Research Workspace
              </span>
            </span>
            <button
              type="button"
              onClick={() => setIsSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden p-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-mono tracking-wider text-[#94A3B8]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse" aria-hidden="true" />
            SYNCED WITH SUPABASE
          </div>
        </div>

        {/* Action CTAs */}
        <div className="p-3.5 sm:p-4 flex flex-col gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveView("research");
              setActiveReport(null);
              setIsSearching(false);
              setSearchTopic("");
              setIsSidebarOpen(false);
            }}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-[#16181D] hover:bg-[#202328] border border-border-custom hover:border-[#38BDF8]/50 text-white font-mono font-bold text-xs flex items-center justify-center gap-2 tracking-wider transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
            New Research
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView("pdf");
              setActiveReport(null);
              setIsSearching(false);
              setIsSidebarOpen(false);
            }}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-[#16181D] hover:bg-[#202328] border border-border-custom hover:border-[#10B981]/50 text-white font-mono font-bold text-xs flex items-center justify-center gap-2 tracking-wider transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
            PDF Analyst
          </button>
        </div>

        {/* Recent Researches List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-4 pb-4 flex flex-col gap-1.5 custom-scroll">
          <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#94A3B8] mb-1.5 px-1 tabular-nums">
            Recent Researches ({reports.length})
          </div>

          {reports.length > 0 ? (
            reports.map((rep) => {
              const isSelected = activeReport?.id === rep.id;
              const isPdf = rep.type === "pdf_analysis";
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => {
                    setActiveReport(rep);
                    persistLastActiveReport(rep.id);
                    setActiveView(isPdf ? "pdf" : "research");
                    setIsSearching(false);
                    setIsSidebarOpen(false);
                  }}
                  className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer flex flex-col gap-1.5 ${
                    isSelected
                      ? "bg-[#16181D] border-l-2 border-l-[#38BDF8] border-y-border-custom border-r-border-custom text-white"
                      : "bg-transparent hover:bg-[#16181D]/50 border-l-2 border-l-transparent border-y-transparent border-r-transparent text-gray-400 hover:text-white"
                  }`}
                >
                  <div className="text-xs font-semibold line-clamp-2 leading-relaxed">
                    {rep.topic}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-gray-500 pt-1.5 border-t border-border-custom/30">
                    <span className="flex items-center gap-1 tabular-nums shrink-0">
                      <Clock className="w-3 h-3 text-gray-600" aria-hidden="true" />
                      {new Date(rep.timestamp).toLocaleDateString()}
                    </span>
                    {isPdf ? (
                      <span className="text-[9px] font-bold text-[#10B981] uppercase tracking-wider">
                        PDF
                      </span>
                    ) : rep.hasAudio ? (
                      <span className="text-[9px] font-bold text-[#38BDF8] uppercase tracking-wider">
                        Audio
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })
          ) : (
            <div className="flex flex-col items-center justify-center py-14 text-center text-gray-500 border border-dashed border-[#2D3139] rounded-lg px-4">
              <FolderGit2 className="w-8 h-8 text-gray-600 stroke-[1.5]" aria-hidden="true" />
              <div className="text-xs font-mono font-bold mt-3 text-[#94A3B8]">
                No Saved Reports
              </div>
              <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                Start a research topic or upload a PDF to build your library.
              </p>
            </div>
          )}
        </div>

        {/* Clean User Profile Footer (no MFA clutter) */}
        <div className="p-3.5 sm:p-4 safe-pb border-t border-[#2D3139] bg-[#090B0F] shrink-0">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#16181D] border border-[#2D3139] flex items-center justify-center text-xs font-mono font-bold text-[#38BDF8] shrink-0">
                {userInitials}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-white truncate leading-tight">
                  {user.displayName || user.email?.split("@")[0] || "Scholar"}
                </span>
                <span
                  className="text-[10px] font-mono text-gray-500 truncate mt-0.5 leading-tight"
                  title={user.email || ""}
                >
                  {user.email}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                const supabase = await getSupabaseClient();
                await supabase.auth.signOut();
                localStorage.removeItem(`argus_reports_${user.uid}`);
                setIsSidebarOpen(false);
              }}
              aria-label="Log out"
              title="Log out"
              className="min-h-[38px] px-2.5 border border-[#2D3139] hover:border-red-500/70 hover:text-red-300 text-gray-400 transition-colors font-mono text-[10px] font-bold rounded-lg cursor-pointer shrink-0 flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline uppercase tracking-wider">Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {isSidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-black/75 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* 2. MAIN CONTENT COLUMN */}
      <main className="flex-1 min-w-0 flex flex-col h-full overflow-hidden bg-bg-custom">
        {/* Mobile & Tablet Top Header */}
        <header className="lg:hidden flex items-center justify-between gap-3 px-4 safe-pt pb-3 bg-[#090B0F] border-b border-border-custom min-h-[56px] shrink-0 z-30">
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            className="min-h-[40px] min-w-[40px] -ml-1 text-gray-300 hover:text-white hover:bg-white/5 rounded-lg transition-colors cursor-pointer flex items-center justify-center"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="font-serif-editorial font-bold text-lg text-white truncate">
            Argus{" "}
            <span className="font-sans font-normal text-[10px] text-[#94A3B8]">
              / {activeView === "pdf" ? "PDF Analyst" : "Research"}
            </span>
          </div>

          <div className="w-8 h-8 flex items-center justify-center rounded-full bg-[#16181D] border border-border-custom text-[11px] font-mono font-bold text-[#38BDF8] shrink-0">
            {userInitials}
          </div>
        </header>

        {/* Dismissible Error Banner */}
        {searchError && (
          <div
            role="alert"
            className="mx-4 mt-4 sm:mx-6 p-3.5 sm:p-4 rounded-lg border border-red-900/50 bg-red-950/20 text-red-100 flex items-start gap-3 shrink-0"
          >
            <XOctagon className="w-5 h-5 text-[#F43F5E] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-red-400">
                Pipeline Exception
              </div>
              <div className="text-xs text-gray-300 mt-1 leading-relaxed">{searchError}</div>
            </div>
            <button
              type="button"
              onClick={() => setSearchError(null)}
              aria-label="Dismiss error"
              className="p-1.5 text-gray-400 hover:text-white rounded cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* VIEW A: PDF ANALYST */}
        {activeView === "pdf" && (
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
            <PdfAnalyst
              activeAnalysis={activeReport}
              onAnalysisSuccess={(rep) => {
                setReports((prev) => {
                  const updated = prev.filter((r) => r.id !== rep.id);
                  return [rep, ...updated];
                });
                setActiveReport(rep);
                persistLastActiveReport(rep.id);
              }}
            />
          </div>
        )}

        {/* VIEW B: SEARCH INITIATION */}
        {activeView === "research" && !isSearching && !activeReport && (
          <div className="flex-1 min-h-0 flex items-center justify-center px-4 py-8 sm:p-8 md:p-12 overflow-y-auto custom-scroll">
            <div className="max-w-2xl w-full flex flex-col gap-6 sm:gap-8">
              <div className="text-center">
                <div className="inline-flex p-3 bg-[#16181D] border border-border-custom rounded-2xl mb-4">
                  <Bot className="w-7 h-7 sm:w-8 sm:h-8 text-[#38BDF8]" aria-hidden="true" />
                </div>
                <h1 className="text-[clamp(1.75rem,1.25rem+2.2vw,2.75rem)] font-serif-editorial font-bold tracking-tight text-white mb-3 leading-tight">
                  Argus Research Engine
                </h1>
                <p className="text-xs sm:text-sm text-gray-400 max-w-xl mx-auto leading-relaxed">
                  Enter any scientific, academic, or technical topic to run grounded sourcing, audit source credibility, synthesize a cited report, and generate an audio briefing saved to your account.
                </p>
              </div>

              {/* Responsive Query Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleLaunchResearch(searchTopic);
                }}
                className="relative group"
              >
                <div className="absolute -inset-0.5 bg-[#38BDF8]/15 rounded-xl blur opacity-60 group-focus-within:opacity-100 transition-opacity pointer-events-none" />
                <div className="relative flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-0 bg-[#16181D] border border-border-custom rounded-xl p-2 sm:p-1.5 focus-within:border-cyan-500/60 transition-colors">
                  <div className="flex items-center flex-1 min-w-0">
                    <Search className="w-4 h-4 text-[#94A3B8] ml-2.5 shrink-0" aria-hidden="true" />
                    <input
                      type="text"
                      aria-label="Research topic"
                      placeholder="e.g. CRISPR prime editing vs base editing..."
                      value={searchTopic}
                      onChange={(e) => setSearchTopic(e.target.value)}
                      className="flex-1 min-w-0 h-11 sm:h-12 bg-transparent px-3 text-sm text-white focus:outline-none placeholder:text-gray-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!searchTopic.trim()}
                    className="w-full sm:w-auto min-h-[44px] bg-[#38BDF8] hover:bg-[#58cbfd] px-5 rounded-lg text-black font-mono font-bold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer shrink-0"
                  >
                    RUN ANALYSIS
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </form>

              {/* Suggested Topics Grid */}
              <div className="space-y-3">
                <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-gray-500 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" />
                  Suggested Topics
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {suggestedTopics.map((topic, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setSearchTopic(topic);
                        handleLaunchResearch(topic);
                      }}
                      className="text-left p-3.5 sm:p-4 rounded-xl bg-[#16181D]/50 hover:bg-[#16181D] border border-border-custom hover:border-gray-500 text-xs text-gray-300 hover:text-white transition-colors flex items-center justify-between gap-3 group cursor-pointer"
                    >
                      <span className="line-clamp-2 leading-relaxed">{topic}</span>
                      <ArrowRight
                        className="w-3.5 h-3.5 text-[#38BDF8] opacity-60 sm:opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW C: LIVE AGENT STREAMING CONSOLE */}
        {activeView === "research" && isSearching && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0A0B0E]">
            {/* Header info bar */}
            <div className="px-4 py-4 sm:px-6 sm:py-5 border-b border-border-custom bg-[#16181D]/80 backdrop-blur flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#38BDF8] flex items-center gap-2">
                  <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#38BDF8] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-[#38BDF8]" />
                  </span>
                  Active Research Pipeline
                </h2>
                <div className="text-sm font-medium text-white mt-1 truncate">
                  {searchTopic}
                </div>
              </div>
              <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums shrink-0">
                <div className="px-2.5 py-1 bg-emerald-950/30 border border-emerald-900/40 rounded-md text-[#10B981]">
                  VETTED: {criticAuditedCounts.approved}
                </div>
                <div className="px-2.5 py-1 bg-red-950/30 border border-red-900/40 rounded-md text-[#F43F5E]">
                  EXCISED: {criticAuditedCounts.removed}
                </div>
              </div>
            </div>

            {/* Compact Responsive Stage Track */}
            <div className="bg-[#16181D] mx-4 mt-4 sm:mx-6 border border-border-custom rounded-xl p-3.5 sm:p-5 shrink-0">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500">
                  Pipeline Stage
                </span>
                <span className="text-[10px] font-mono text-[#38BDF8] truncate">
                  {activeStep}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 custom-scroll">
                {AGENT_SEQUENCE.map((agent, i) => {
                  const isCurrent = activeAgent === agent.key;
                  const isCompleted =
                    AGENT_SEQUENCE.findIndex((x) => x.key === activeAgent) > i;

                  return (
                    <React.Fragment key={agent.key}>
                      <div className="flex flex-col items-center gap-1.5 min-w-[60px] shrink-0">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center font-mono text-xs font-bold transition-all ${
                            isCurrent
                              ? "bg-[#38BDF8] text-black border-2 border-[#38BDF8] shadow-[0_0_15px_rgba(56,189,248,0.45)]"
                              : isCompleted
                                ? "border-2 border-[#10B981] text-[#10B981] bg-bg-custom"
                                : "border-2 border-border-custom text-gray-500 bg-bg-custom"
                          }`}
                        >
                          {agent.number}
                        </div>
                        <span
                          className={`text-[10px] font-mono uppercase font-bold tracking-wider ${
                            isCurrent
                              ? "text-[#38BDF8]"
                              : isCompleted
                                ? "text-[#10B981]"
                                : "text-gray-500"
                          }`}
                        >
                          {agent.label}
                        </span>
                      </div>
                      {i < AGENT_SEQUENCE.length - 1 && (
                        <div
                          aria-hidden="true"
                          className={`h-px flex-1 min-w-[12px] -mt-5 ${
                            isCompleted ? "bg-[#10B981]/60" : "bg-border-custom"
                          }`}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Mobile/Tablet toggle between Logs & Sources */}
            <div
              role="tablist"
              aria-label="Stream panels"
              className="xl:hidden flex mx-4 mt-3 sm:mx-6 border-b border-border-custom shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={streamPanel === "logs"}
                onClick={() => setStreamPanel("logs")}
                className={`px-4 py-2.5 text-[11px] font-mono font-bold uppercase tracking-wider cursor-pointer ${
                  streamPanel === "logs" ? "text-white" : "text-gray-500 hover:text-gray-300"
                }`}
              >
                Live Logs ({timelineLogs.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={streamPanel === "sources"}
                onClick={() => setStreamPanel("sources")}
                className={`px-4 py-2.5 text-[11px] font-mono font-bold uppercase tracking-wider cursor-pointer ${
                  streamPanel === "sources" ? "text-white" : "text-gray-500 hover:text-gray-300"
                }`}
              >
                Sources ({approvedLinks.length + removedLinks.length || rawVettedLinks.length})
              </button>
            </div>

            {/* Logs + Sources Grid */}
            <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 p-4 sm:p-6 overflow-hidden">
              {/* Terminal Panel */}
              <div
                className={`xl:col-span-8 flex-col min-h-0 h-full bg-[#0D0F13] border border-border-custom rounded-xl overflow-hidden ${
                  streamPanel === "logs" ? "flex" : "hidden xl:flex"
                }`}
              >
                <div className="px-4 py-2.5 bg-[#16181D] border-b border-border-custom flex items-center justify-between gap-2 font-mono text-[10px] shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Terminal className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                    <span className="text-gray-300 font-bold uppercase tracking-widest truncate">
                      Thread Metrics Stream
                    </span>
                  </div>
                  <span className="text-gray-400 font-bold shrink-0">
                    {activeStep}
                  </span>
                </div>

                <div className="flex-1 min-h-0 p-4 sm:p-5 font-mono text-[11px] overflow-y-auto space-y-2.5 custom-scroll">
                  <div className="text-[#38BDF8]/80">
                    {`>>> Initializing state network...`}
                  </div>
                  {timelineLogs.map((log) => (
                    <div
                      key={log.id}
                      className="leading-relaxed flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-3"
                    >
                      <span className="text-gray-600 shrink-0 tabular-nums">
                        [{log.timestamp}]
                      </span>
                      <span className="text-[#10B981] font-semibold shrink-0">
                        [{log.agent}]
                      </span>
                      <span className="text-gray-300 min-w-0">{log.message}</span>
                    </div>
                  ))}
                  <div ref={terminalEndRef} />
                </div>

                <div className="p-3.5 sm:p-4 bg-[#11161d]/80 border-t border-border-custom flex items-center gap-3 shrink-0">
                  <RefreshCw className="w-4 h-4 text-[#38BDF8] animate-spin shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-mono text-gray-300 truncate">
                    {progressMessage}
                  </span>
                </div>
              </div>

              {/* Discovery Tracker Panel */}
              <div
                className={`xl:col-span-4 flex-col min-h-0 h-full bg-[#0D0F13] border border-border-custom rounded-xl overflow-hidden p-4 sm:p-5 ${
                  streamPanel === "sources" ? "flex" : "hidden xl:flex"
                }`}
              >
                <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#94A3B8] border-b border-border-custom pb-3 flex items-center justify-between gap-2 mb-3 shrink-0">
                  <span>Resolved Sources</span>
                  {approvedLinks.length > 0 || removedLinks.length > 0 ? (
                    <span className="text-[9px] text-[#10B981] bg-[#10B981]/10 px-2 py-0.5 rounded border border-[#10B981]/20 font-bold">
                      AUDITED
                    </span>
                  ) : (
                    <span className="text-[9px] text-[#38BDF8] bg-[#38BDF8]/10 px-2 py-0.5 rounded border border-[#38BDF8]/20 font-bold">
                      LIVE
                    </span>
                  )}
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto space-y-4 custom-scroll">
                  {approvedLinks.length > 0 || removedLinks.length > 0 ? (
                    <>
                      {approvedLinks.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[10px] font-mono text-emerald-400 font-bold flex items-center gap-1.5 sticky top-0 bg-[#0D0F13] py-1">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            SELECTED ({approvedLinks.length})
                          </div>
                          {approvedLinks.map((link, idx) => (
                            <div
                              key={`approved-${idx}`}
                              className="p-3 bg-emerald-950/10 border border-emerald-900/35 rounded-lg"
                            >
                              <div className="text-xs font-semibold text-emerald-400 truncate">
                                {link.title}
                              </div>
                              <div className="text-[10px] text-gray-500 font-mono mt-0.5 truncate">
                                {link.url}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {removedLinks.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[10px] font-mono text-amber-400 font-bold flex items-center gap-1.5 sticky top-0 bg-[#0D0F13] py-1">
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                            DISCARDED ({removedLinks.length})
                          </div>
                          {removedLinks.map((link, idx) => (
                            <div
                              key={`removed-${idx}`}
                              className="p-3 bg-red-950/15 border border-red-900/30 rounded-lg flex flex-col gap-1"
                            >
                              <div className="text-xs font-semibold text-red-400 truncate">
                                {link.title}
                              </div>
                              <div className="text-[10px] text-gray-500 font-mono truncate">
                                {link.url}
                              </div>
                              <div className="text-[10px] border-l border-red-500/40 pl-2 text-gray-400 italic">
                                {link.reason}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : rawVettedLinks.length > 0 ? (
                    <div className="space-y-2">
                      <div className="text-[10px] font-mono text-cyan-400 font-bold flex items-center gap-1.5 sticky top-0 bg-[#0D0F13] py-1">
                        <Search className="w-3.5 h-3.5" aria-hidden="true" />
                        RAW CANDIDATES ({rawVettedLinks.length})
                      </div>
                      {rawVettedLinks.map((link, idx) => (
                        <div
                          key={`raw-${idx}`}
                          className="p-3 bg-[#16181D]/60 border border-border-custom/60 rounded-lg"
                        >
                          <div className="text-xs font-semibold text-white truncate">
                            {link.title}
                          </div>
                          <div className="text-[10px] text-gray-500 font-mono mt-0.5 truncate">
                            {link.url}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center py-12 text-gray-600">
                      <Bot className="w-8 h-8 animate-pulse stroke-[1.5]" aria-hidden="true" />
                      <div className="text-[11px] font-mono mt-3 text-gray-500">
                        Evaluating search bounds...
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW D: REPORT VIEWER */}
        {activeView === "research" && activeReport && !isSearching && (
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
            <ReportViewer
              report={activeReport}
              onMarkdownLoaded={(markdown) => {
                setActiveReport((prev) =>
                  prev ? { ...prev, markdownContent: markdown } : null
                );
                setReports((prev) =>
                  prev.map((r) =>
                    r.id === activeReport.id
                      ? { ...r, markdownContent: markdown }
                      : r
                  )
                );
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
}
