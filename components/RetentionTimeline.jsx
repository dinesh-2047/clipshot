"use client";

import { useMemo, useRef, useState } from "react";
import { Flame, MessageSquareText } from "lucide-react";
import { formatTimecode } from "@/lib/youtube-url";

/**
 * Interactive Most Replayed Retention Heatmap + Comment Traffic Spike Scrubber.
 * Supports clicking to seek and dragging In/Out handles to refine clip boundaries.
 */
export default function RetentionTimeline({
  duration = 120,
  heatmap = [],
  commentSpikes = [],
  clipStart = 0,
  clipEnd = 30,
  currentTime = 0,
  onSeek,
  onRangeChange,
}) {
  const trackRef = useRef(null);
  const [draggingHandle, setDraggingHandle] = useState(null);
  const [hoveredSpike, setHoveredSpike] = useState(null);

  const safeDur = Math.max(1, duration || 120);

  // Build smooth SVG polyline/area path for Most Replayed heatmap
  const { areaPath, linePath, peaks } = useMemo(() => {
    const pts =
      heatmap.length > 1
        ? heatmap.map((h) => ({
            x: Math.min(100, Math.max(0, ((h.start + h.end) / 2 / safeDur) * 100)),
            y: 100 - Math.min(96, Math.max(6, h.intensity * 92)),
            intensity: h.intensity,
            time: h.start,
          }))
        : Array.from({ length: 36 }, (_, i) => {
            const x = (i / 35) * 100;
            const y = 78 - Math.sin(i * 0.45) * 10 - (i % 7 === 0 ? 12 : 0);
            return { x, y, intensity: 0.25, time: (x / 100) * safeDur };
          });

    const line = pts.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(2)} 100 L ${pts[0].x.toFixed(2)} 100 Z`;
    const hotPeaks = pts.filter((p) => p.intensity >= 0.68).slice(0, 5);
    return { areaPath: area, linePath: line, peaks: hotPeaks };
  }, [heatmap, safeDur]);

  const timeFromPointer = (clientX) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Number((ratio * safeDur).toFixed(2));
  };

  const handlePointerDown = (e) => {
    if (draggingHandle) return;
    const t = timeFromPointer(e.clientX);
    onSeek?.(t);
  };

  const handlePointerMove = (e) => {
    if (!draggingHandle) return;
    const t = timeFromPointer(e.clientX);
    if (draggingHandle === "start") {
      const nextStart = Math.min(t, clipEnd - 5);
      onRangeChange?.(Math.max(0, nextStart), clipEnd);
    } else if (draggingHandle === "end") {
      const nextEnd = Math.max(t, clipStart + 5);
      onRangeChange?.(clipStart, Math.min(safeDur, nextEnd));
    }
  };

  const handlePointerUp = () => {
    if (draggingHandle) setDraggingHandle(null);
  };

  const startPct = Math.min(100, Math.max(0, (clipStart / safeDur) * 100));
  const endPct = Math.min(100, Math.max(startPct + 1, (clipEnd / safeDur) * 100));
  const playPct = Math.min(100, Math.max(0, (currentTime / safeDur) * 100));

  return (
    <div className="studio-panel rounded-2xl p-4 space-y-3 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-wider text-zinc-300">
            <Flame className="h-3.5 w-3.5 text-[#FF4522]" />
            {heatmap.length > 0 ? "YouTube Most Replayed Curve" : "Signal Cadence Timeline"}
          </span>
          {commentSpikes.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#C8FF00]/10 border border-[#C8FF00]/25 px-2 py-0.5 font-mono text-[11px] text-[#C8FF00]">
              <MessageSquareText className="h-3 w-3" />
              {commentSpikes.length} Comment Spikes
            </span>
          )}
        </div>
        <div className="font-mono text-[11px] text-zinc-400">
          IN <span className="text-white">{formatTimecode(clipStart)}</span> — OUT{" "}
          <span className="text-white">{formatTimecode(clipEnd)}</span>{" "}
          <span className="text-[#C8FF00] ml-1">({(clipEnd - clipStart).toFixed(1)}s)</span>
        </div>
      </div>

      {/* Interactive Timeline Canvas */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="relative h-24 w-full rounded-xl bg-[#07080A] border border-white/10 overflow-hidden cursor-crosshair"
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <defs>
            <linearGradient id="heatFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF4522" stopOpacity="0.55" />
              <stop offset="65%" stopColor="#FF4522" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#FF4522" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill="url(#heatFill)" />
          <path
            d={linePath}
            fill="none"
            stroke={heatmap.length > 0 ? "#FF5C38" : "#4B5563"}
            strokeWidth="1.4"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* Peak hotspot dots */}
        {peaks.map((pk, idx) => (
          <div
            key={idx}
            style={{ left: `${pk.x}%`, top: `${pk.y}%` }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-2 w-2 rounded-full bg-[#FF4522] shadow-[0_0_10px_#FF4522]"
          />
        ))}

        {/* Comment Traffic Pins */}
        {commentSpikes.slice(0, 10).map((sp, idx) => {
          const leftPct = Math.min(99, Math.max(1, (sp.time / safeDur) * 100));
          return (
            <button
              key={idx}
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onSeek?.(sp.time);
              }}
              onMouseEnter={() => setHoveredSpike(sp)}
              onMouseLeave={() => setHoveredSpike(null)}
              style={{ left: `${leftPct}%` }}
              className="absolute bottom-1.5 -translate-x-1/2 z-10 h-3.5 w-1.5 rounded-full bg-[#C8FF00] hover:scale-125 transition"
              title={`${formatTimecode(sp.time)}: ${sp.topComment}`}
            />
          );
        })}

        {/* Active Clip Window Selection */}
        <div
          style={{ left: `${startPct}%`, width: `${endPct - startPct}%` }}
          className="absolute inset-y-0 bg-[#C8FF00]/12 border-y-2 border-[#C8FF00]/75 pointer-events-none"
        />

        {/* Draggable IN Handle */}
        <div
          role="slider"
          aria-label="Clip start time"
          aria-valuenow={clipStart}
          style={{ left: `${startPct}%` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setDraggingHandle("start");
          }}
          className="absolute inset-y-0 -translate-x-1/2 w-3 cursor-ew-resize z-20 flex items-center justify-center group"
        >
          <div className="h-full w-1 bg-[#C8FF00] group-hover:w-1.5 transition-all" />
          <span className="absolute top-1 rounded bg-[#C8FF00] px-1 text-[9px] font-mono font-bold text-[#07080A]">
            IN
          </span>
        </div>

        {/* Draggable OUT Handle */}
        <div
          role="slider"
          aria-label="Clip end time"
          aria-valuenow={clipEnd}
          style={{ left: `${endPct}%` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setDraggingHandle("end");
          }}
          className="absolute inset-y-0 -translate-x-1/2 w-3 cursor-ew-resize z-20 flex items-center justify-center group"
        >
          <div className="h-full w-1 bg-[#C8FF00] group-hover:w-1.5 transition-all" />
          <span className="absolute bottom-1 rounded bg-[#C8FF00] px-1 text-[9px] font-mono font-bold text-[#07080A]">
            OUT
          </span>
        </div>

        {/* Live Playhead */}
        <div
          style={{ left: `${playPct}%` }}
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] z-30"
        />
      </div>

      {hoveredSpike && (
        <div className="rounded-lg bg-[#151820] border border-[#C8FF00]/25 px-3 py-1.5 text-xs text-zinc-200 flex items-center gap-2">
          <span className="font-mono text-[#C8FF00] shrink-0">{formatTimecode(hoveredSpike.time)}</span>
          <span className="truncate">{hoveredSpike.topComment}</span>
        </div>
      )}
    </div>
  );
}

