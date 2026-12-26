import { useEffect, useRef } from "react";
import { createTimeline, stagger, svg } from "animejs";

export function ExtractionDiagram() {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const tl = createTimeline({ defaults: { ease: "outQuart" } });
    const drawables = svg.createDrawable(el.querySelectorAll(".flow-stroke"));
    tl.add(drawables, {
      draw: "0 1",
      duration: 720,
      delay: stagger(90),
    }).add(
      el.querySelectorAll(".flow-node"),
      {
        opacity: [0.35, 1],
        translateY: [8, 0],
        duration: 420,
        delay: stagger(70),
      },
      "-=520"
    );

    return () => {
      tl.pause();
    };
  }, []);

  return (
    <div ref={wrapRef} className="flow-diagram-card">
      <svg
        viewBox="0 0 880 156"
        className="flow-svg"
        role="img"
        aria-label="CrossMac package extraction pipeline from .dmg or .zip through inspector.js, Mach-O check, bottle staging, icon conversion, to native Windows launch"
      >
        <path className="flow-stroke" d="M 136 68 L 194 68" stroke="var(--action-primary)" strokeWidth="2.5" fill="none" />
        <path className="flow-stroke" d="M 326 68 L 384 68" stroke="var(--action-primary)" strokeWidth="2.5" fill="none" />
        <path className="flow-stroke" d="M 520 68 L 578 68" stroke="var(--status-success)" strokeWidth="2.5" fill="none" />
        <path className="flow-stroke" d="M 708 68 L 760 68" stroke="var(--status-success)" strokeWidth="2.5" fill="none" />
        <path className="flow-stroke" d="M 452 96 L 452 128 L 578 128" stroke="var(--status-warning)" strokeWidth="2" strokeDasharray="5 4" fill="none" />

        <g className="flow-node">
          <rect x="16" y="40" width="120" height="56" rx="10" fill="var(--surface-elevated)" stroke="var(--border-control)" strokeWidth="1.5" />
          <line x1="26" y1="41" x2="126" y2="41" stroke="var(--glass-edge-highlight)" strokeWidth="1" />
          <text x="76" y="64" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="600">.dmg / .zip</text>
          <text x="76" y="82" textAnchor="middle" fill="var(--text-muted)" fontSize="11">Drop package</text>
        </g>

        <g className="flow-node">
          <rect x="194" y="40" width="132" height="56" rx="10" fill="var(--surface-elevated)" stroke="var(--border-control)" strokeWidth="1.5" />
          <line x1="204" y1="41" x2="316" y2="41" stroke="var(--glass-edge-highlight)" strokeWidth="1" />
          <text x="260" y="64" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="600">inspector.js</text>
          <text x="260" y="82" textAnchor="middle" fill="var(--text-muted)" fontSize="11">plist + header</text>
        </g>

        <g className="flow-node">
          <rect x="384" y="40" width="136" height="56" rx="10" fill="var(--surface-elevated)" stroke="var(--border-control)" strokeWidth="1.5" />
          <line x1="394" y1="41" x2="510" y2="41" stroke="var(--glass-edge-highlight)" strokeWidth="1" />
          <text x="452" y="64" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="600">Routing Gate</text>
          <text x="452" y="82" textAnchor="middle" fill="var(--text-muted)" fontSize="11">Recipe or runtime</text>
        </g>

        <g className="flow-node">
          <rect x="578" y="40" width="130" height="56" rx="10" fill="var(--surface-elevated)" stroke="var(--status-success)" strokeWidth="1.5" />
          <line x1="588" y1="41" x2="698" y2="41" stroke="var(--glass-edge-highlight)" strokeWidth="1" />
          <text x="643" y="64" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="600">bottles.js</text>
          <text x="643" y="82" textAnchor="middle" fill="var(--text-muted)" fontSize="11">.icns to .ico</text>
        </g>

        <g className="flow-node">
          <rect x="760" y="40" width="104" height="56" rx="10" fill="var(--action-glass-bg)" stroke="var(--action-glass-border)" strokeWidth="1.5" />
          <line x1="770" y1="41" x2="854" y2="41" stroke="var(--action-glass-highlight)" strokeWidth="1" />
          <text x="812" y="64" textAnchor="middle" fill="var(--action-glass-fg)" fontSize="13" fontWeight="600">Launch</text>
          <text x="812" y="82" textAnchor="middle" fill="var(--action-glass-fg)" fontSize="11" fontWeight="500">Shared runtime</text>
        </g>

        <g className="flow-node">
          <rect x="578" y="108" width="286" height="36" rx="18" fill="var(--status-warning-bg)" stroke="var(--status-warning)" strokeWidth="1.3" />
          <text x="721" y="130" textAnchor="middle" fill="var(--status-warning)" fontSize="12" fontWeight="600">macOS-Only Binary flagged before extraction</text>
        </g>
      </svg>
    </div>
  );
}
