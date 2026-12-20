"use client";

import { useEffect, useRef, useState } from "react";
import { Radio, Users, Zap, Scissors, MessageCircle } from "lucide-react";

export default function LiveRadarPanel({
  videoId,
  liveDetails,
  apiKey,
  onCaptureLiveMoment,
}) {
  const [pulse, setPulse] = useState(null);
  const [history, setHistory] = useState([12, 18, 14, 22, 29, 25, 34]);
  const pageTokenRef = useRef("");

  useEffect(() => {
    if (!videoId) return;
    let active = true;
    let timer = null;

    const poll = async () => {
      try {
        const params = new URLSearchParams({ videoId });
        if (liveDetails?.activeLiveChatId) {
          params.set("liveChatId", liveDetails.activeLiveChatId);
        }
        if (pageTokenRef.current) {
          params.set("pageToken", pageTokenRef.current);
        }

        const res = await fetch(`/api/live-pulse?${params.toString()}`, {
          headers: apiKey ? { "x-youtube-api-key": apiKey } : {},
        });
        const data = await res.json();
        if (!active) return;

        setPulse(data);
        if (data.nextPageToken) {
          pageTokenRef.current = data.nextPageToken;
        }
        if (typeof data.velocityPerMin === "number") {
          setHistory((prev) => [...prev.slice(-15), data.velocityPerMin]);
        }

        const waitMs = Math.max(4000, data.pollingIntervalMillis || 6000);
        if (data.liveApiActive) {
          timer = setTimeout(poll, waitMs);
        }
      } catch {
        if (active) timer = setTimeout(poll, 10000);
      }
    };

    poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [videoId, liveDetails?.activeLiveChatId, apiKey]);

  const viewers = pulse?.concurrentViewers ?? liveDetails?.concurrentViewers;

  return (
    <div className="studio-panel rounded-2xl p-4 space-y-3 border-[#FF4522]/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF4522] opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FF4522]" />
          </span>
          <span className="text-xs font-mono uppercase tracking-wider font-bold text-white">
            Live Stream Radar
          </span>
          {pulse?.spikeDetected && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FF4522] px-2 py-0.5 text-[10px] font-mono font-bold text-white">
              <Zap className="h-3 w-3" /> CHAT SPIKE DETECTED
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onCaptureLiveMoment?.()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8FF00] px-3 py-1.5 text-xs font-bold text-[#07080A] hover:brightness-105 transition"
        >
          <Scissors className="h-3.5 w-3.5" />
          Capture Live 45s Clip
        </button>
      </div>

      {/* Telemetry Readouts */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-[#07080A] border border-white/8 p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-mono text-zinc-400">
            <Users className="h-3 w-3 text-[#FF4522]" /> VIEWERS
          </div>
          <div className="mt-1 font-mono text-sm font-bold text-white">
            {viewers ? viewers.toLocaleString() : "Live"}
          </div>
        </div>

        <div className="rounded-xl bg-[#07080A] border border-white/8 p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-mono text-zinc-400">
            <Radio className="h-3 w-3 text-[#C8FF00]" /> CHAT / MIN
          </div>
          <div className="mt-1 font-mono text-sm font-bold text-[#C8FF00]">
            {pulse?.liveApiActive ? pulse.velocityPerMin : "--"}
          </div>
        </div>

        <div className="rounded-xl bg-[#07080A] border border-white/8 p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-mono text-zinc-400">
            <Zap className="h-3 w-3 text-amber-400" /> HYPE RATIO
          </div>
          <div className="mt-1 font-mono text-sm font-bold text-white">
            {pulse?.liveApiActive ? `${pulse.hypeRatio}%` : "--"}
          </div>
        </div>
      </div>

      {/* Mini Chat Velocity Bars */}
      <div className="flex items-end gap-1 h-10 rounded-xl bg-[#07080A] border border-white/8 px-2.5 py-2">
        {history.map((val, i) => {
          const maxVal = Math.max(20, ...history);
          const pct = Math.max(12, Math.round((val / maxVal) * 100));
          const hot = val >= 40;
          return (
            <div
              key={i}
              style={{ height: `${pct}%` }}
              className={`flex-1 rounded-sm transition-all ${
                hot ? "bg-[#FF4522]" : "bg-zinc-700"
              }`}
            />
          );
        })}
      </div>

      {pulse?.messages?.length > 0 ? (
        <div className="max-h-28 overflow-y-auto space-y-1 text-xs">
          {pulse.messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-2 rounded-lg px-2 py-1 ${
                m.isHype ? "bg-[#FF4522]/12 text-white" : "text-zinc-400"
              }`}
            >
              <MessageCircle className="h-3 w-3 mt-0.5 shrink-0 opacity-60" />
              <span className="font-semibold text-zinc-200 shrink-0">{m.author}:</span>
              <span className="truncate">{m.text}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-zinc-400">
          {pulse?.note || "Monitoring live YouTube stream DVR window."}
        </p>
      )}
    </div>
  );
}

