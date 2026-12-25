import React, { useEffect, useId, useState } from "react";
import { AlertCircle, Check, Code2, Copy, Network } from "lucide-react";

interface MermaidDiagramProps {
  chart: string;
}

let mermaidInitialized = false;

function normalizeMermaidSource(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/[\u00A0\u202F]/g, " ")
    .replace(/\u200B/g, "")
    .trim();
}

function getDiagramLabel(source: string): string {
  const firstLine = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith("%%"));
  if (!firstLine) return "System Architecture Diagram";
  if (/^sequenceDiagram/i.test(firstLine)) return "Sequence Diagram";
  if (/^stateDiagram/i.test(firstLine)) return "State Transition Diagram";
  if (/^erDiagram/i.test(firstLine)) return "Entity-Relationship Diagram";
  if (/^classDiagram/i.test(firstLine)) return "Class Diagram";
  return "System Architecture Diagram";
}

export default function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const reactId = useId();
  const safeDomId = `argus-mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const normalized = normalizeMermaidSource(chart);
  const label = getDiagramLabel(normalized);

  const [svg, setSvg] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<"diagram" | "source">("diagram");
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    async function renderChart() {
      try {
        const mod = await import("mermaid");
        const mermaid = mod.default;

        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "base",
            flowchart: {
              curve: "basis",
              padding: 16,
              nodeSpacing: 36,
              rankSpacing: 46,
            },
            themeVariables: {
              background: "#0D0F13",
              primaryColor: "#161B22",
              primaryTextColor: "#F8FAFC",
              primaryBorderColor: "#38BDF8",
              secondaryColor: "#111827",
              secondaryTextColor: "#E2E8F0",
              secondaryBorderColor: "#2D3139",
              tertiaryColor: "#0F172A",
              tertiaryTextColor: "#CBD5E1",
              tertiaryBorderColor: "#334155",
              lineColor: "#38BDF8",
              textColor: "#E2E8F0",
              mainBkg: "#161B22",
              nodeBorder: "#38BDF8",
              clusterBkg: "#0F131A",
              clusterBorder: "#2D3139",
              titleColor: "#7DD3FC",
              edgeLabelBackground: "#0D0F13",
              fontFamily: '"Inter", system-ui, sans-serif',
              fontSize: "13px",
            },
          });
          mermaidInitialized = true;
        }

        const uniqueId = `${safeDomId}-${Date.now()}`;
        const { svg: renderedSvg } = await mermaid.render(uniqueId, normalized);
        if (!cancelled) {
          setSvg(renderedSvg);
          setIsLoading(false);
        }
      } catch (err: any) {
        // Remove any temporary error SVG Mermaid leaves in document.body
        document
          .querySelectorAll(`[id^="d${safeDomId}"]`)
          .forEach((el) => el.remove());
        if (!cancelled) {
          setError(err?.message || "Could not render diagram syntax.");
          setSvg("");
          setIsLoading(false);
        }
      }
    }

    renderChart();
    return () => {
      cancelled = true;
    };
  }, [normalized, safeDomId]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(normalized);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  return (
    <figure className="my-6 rounded-xl border border-border-custom bg-[#0D0F13] overflow-hidden shadow-lg shadow-black/20">
      <figcaption className="px-4 py-2.5 bg-[#16181D] border-b border-border-custom flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#38BDF8] flex items-center gap-2">
          <Network className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {label}
        </span>

        <div className="flex items-center gap-1.5">
          {!error && (
            <div className="flex items-center bg-[#0D0F13] border border-border-custom rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("diagram")}
                className={`px-2.5 py-1 text-[10px] font-mono font-bold uppercase rounded cursor-pointer transition-colors ${
                  viewMode === "diagram"
                    ? "bg-[#38BDF8] text-black"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                Diagram
              </button>
              <button
                type="button"
                onClick={() => setViewMode("source")}
                className={`px-2.5 py-1 text-[10px] font-mono font-bold uppercase rounded cursor-pointer transition-colors flex items-center gap-1 ${
                  viewMode === "source"
                    ? "bg-[#38BDF8] text-black"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                <Code2 className="w-3 h-3" aria-hidden="true" />
                Source
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy diagram source"
            className="px-2.5 py-1 text-[10px] font-mono font-bold uppercase rounded-lg border border-border-custom bg-[#0D0F13] text-gray-300 hover:text-white hover:border-gray-500 transition-colors cursor-pointer flex items-center gap-1"
          >
            {copied ? (
              <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3 h-3" aria-hidden="true" />
            )}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </figcaption>

      {error ? (
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs text-amber-300 font-mono">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Showing raw blueprint source (diagram syntax could not be rendered).
          </div>
          <pre className="m-0 overflow-x-auto custom-scroll bg-[#090B0E] border border-border-custom rounded-lg p-3.5 text-xs text-gray-300 font-mono leading-relaxed">
            <code>{normalized}</code>
          </pre>
        </div>
      ) : viewMode === "source" ? (
        <pre className="m-0 overflow-x-auto custom-scroll p-4 text-xs text-cyan-200/90 font-mono leading-relaxed bg-[#090B0E]">
          <code>{normalized}</code>
        </pre>
      ) : isLoading ? (
        <div className="p-8 flex items-center justify-center text-xs font-mono text-gray-400 animate-pulse">
          Rendering architecture diagram...
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label={label}
          className="mermaid-container p-4 sm:p-6 overflow-x-auto custom-scroll flex justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
    </figure>
  );
}
