"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Smartphone,
  Monitor,
  Square,
  Sparkles,
  Languages,
  AlertCircle,
} from "lucide-react";
import { formatTimecode } from "@/lib/youtube-url";
import { SUBTITLE_PRESETS } from "@/lib/subtitle-formatter";

/**
 * Real-time YouTube IFrame Player synced at 60fps with:
 *  - Explicit non-collapsing 9:16 / 1:1 / 16:9 viewport geometry
 *  - Imperative DOM mount container (prevents React/YT.Player iframe conflicts)
 *  - Creator-uploaded Multi-Language Dubbed Audio Track streaming & sync
 *  - Live animated kinetic word-by-word subtitle overlay
 */
export default function ClipViewportPlayer({
  videoId,
  clipStart = 0,
  clipEnd = 30,
  cues = [],
  aspect = "9:16",
  onAspectChange,
  reframeMode = "center",
  onReframeModeChange,
  subtitleStyle,
  currentTime,
  onTimeUpdate,
  seekTarget,
  audioTracks = [],
  selectedAudioLang = "",
  onAudioLangChange,
}) {
  const mountContainerRef = useRef(null);
  const playerRef = useRef(null);
  const dubAudioRef = useRef(null);
  const clipStartRef = useRef(clipStart);
  const onTimeUpdateRef = useRef(onTimeUpdate);

  const [playerReady, setPlayerReady] = useState(false);
  const [embedError, setEmbedError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [loopClip, setLoopClip] = useState(true);
  const [dubLoading, setDubLoading] = useState(false);

  const defaultTrack = useMemo(
    () => audioTracks.find((t) => t.isOriginal || t.isDefault) || audioTracks[0],
    [audioTracks]
  );
  const isCustomDubActive = Boolean(
    selectedAudioLang && defaultTrack && selectedAudioLang !== defaultTrack.language
  );

  useEffect(() => {
    clipStartRef.current = clipStart;
  }, [clipStart]);

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
  }, [onTimeUpdate]);

  const preset = SUBTITLE_PRESETS[subtitleStyle?.presetId] || SUBTITLE_PRESETS.kinetic;
  const clipDuration = Math.max(1, clipEnd - clipStart);

  // Initialize official YouTube IFrame Player API using an imperative child div
  useEffect(() => {
    const container = mountContainerRef.current;
    if (!videoId || !container) return;
    let mounted = true;

    const initPlayer = () => {
      if (!mounted || !window.YT?.Player) return;

      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {}
        playerRef.current = null;
      }

      container.innerHTML = "";
      const targetEl = document.createElement("div");
      targetEl.style.width = "100%";
      targetEl.style.height = "100%";
      container.appendChild(targetEl);

      playerRef.current = new window.YT.Player(targetEl, {
        width: "100%",
        height: "100%",
        videoId,
        playerVars: {
          autoplay: 0,
          controls: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          start: Math.floor(clipStartRef.current),
          enablejsapi: 1,
          origin: typeof window !== "undefined" ? window.location.origin : undefined,
        },
        events: {
          onReady: () => {
            if (!mounted) return;
            setEmbedError(false);
            setPlayerReady(true);
            playerRef.current?.seekTo(clipStartRef.current, true);
          },
          onError: () => {
            if (!mounted) return;
            setEmbedError(true);
          },
          onStateChange: (ev) => {
            if (!mounted) return;
            const playing = ev.data === window.YT.PlayerState.PLAYING;
            setIsPlaying(playing);
          },
        },
      });
    };

    if (window.YT?.Player) {
      initPlayer();
    } else {
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevCallback?.();
        initPlayer();
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        document.body.appendChild(tag);
      }
    }

    return () => {
      mounted = false;
      try {
        playerRef.current?.destroy();
      } catch {}
      playerRef.current = null;
      container.innerHTML = "";
    };
  }, [videoId]);

  // Mute YouTube iframe when a dubbed audio track is active; unmute when back to original
  useEffect(() => {
    const p = playerRef.current;
    const audio = dubAudioRef.current;
    if (!p || !playerReady) return;

    if (isCustomDubActive) {
      p.mute?.();
      if (audio) {
        audio.muted = isMuted;
        audio.currentTime = p.getCurrentTime?.() || clipStartRef.current;
        if (isPlaying) {
          audio.play().catch(() => {});
        }
      }
    } else {
      if (!isMuted) p.unMute?.();
      if (audio) {
        audio.pause();
      }
    }
  }, [isCustomDubActive, playerReady, isMuted, isPlaying]);

  // Seek when user selects a different clip
  useEffect(() => {
    if (!playerReady || !playerRef.current) return;
    playerRef.current.seekTo(clipStart, true);
    if (dubAudioRef.current && isCustomDubActive) {
      dubAudioRef.current.currentTime = clipStart;
    }
    onTimeUpdateRef.current?.(clipStart);
  }, [clipStart, playerReady, isCustomDubActive]);

  // Seek when timeline is clicked
  useEffect(() => {
    if (seekTarget == null || !playerReady || !playerRef.current) return;
    playerRef.current.seekTo(seekTarget, true);
    if (dubAudioRef.current && isCustomDubActive) {
      dubAudioRef.current.currentTime = seekTarget;
    }
    onTimeUpdateRef.current?.(seekTarget);
  }, [seekTarget, playerReady, isCustomDubActive]);

  // 60fps timecode poll + clip loop + dubbed audio sync
  useEffect(() => {
    if (!playerReady) return;
    let rafId = 0;

    const tick = () => {
      const p = playerRef.current;
      if (p && typeof p.getCurrentTime === "function") {
        const t = p.getCurrentTime();
        if (typeof t === "number" && !Number.isNaN(t)) {
          onTimeUpdateRef.current?.(t);

          // Keep dubbed <audio> locked in sync with YouTube video
          const audio = dubAudioRef.current;
          if (audio && isCustomDubActive) {
            if (isPlaying && audio.paused) {
              audio.currentTime = t;
              audio.play().catch(() => {});
            } else if (!isPlaying && !audio.paused) {
              audio.pause();
            } else if (isPlaying && Math.abs(audio.currentTime - t) > 0.35) {
              audio.currentTime = t;
            }
          }

          if (isPlaying && t >= clipEnd) {
            if (loopClip) {
              p.seekTo(clipStart, true);
              if (audio && isCustomDubActive) {
                audio.currentTime = clipStart;
              }
            } else {
              p.pauseVideo();
              audio?.pause();
            }
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playerReady, isPlaying, clipStart, clipEnd, loopClip, isCustomDubActive]);

  const togglePlay = () => {
    const p = playerRef.current;
    if (!p) return;
    if (isPlaying) {
      p.pauseVideo();
      dubAudioRef.current?.pause();
    } else {
      const t = p.getCurrentTime?.() || clipStart;
      if (t < clipStart || t >= clipEnd) {
        p.seekTo(clipStart, true);
        if (dubAudioRef.current && isCustomDubActive) {
          dubAudioRef.current.currentTime = clipStart;
        }
      }
      p.playVideo();
      if (dubAudioRef.current && isCustomDubActive) {
        dubAudioRef.current.play().catch(() => {});
      }
    }
  };

  const toggleMute = () => {
    const p = playerRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);

    if (isCustomDubActive) {
      p?.mute?.();
      if (dubAudioRef.current) dubAudioRef.current.muted = nextMuted;
    } else if (p) {
      if (nextMuted) p.mute();
      else p.unMute();
    }
  };

  const relTime = Math.max(0, currentTime - clipStart);
  const activeCue = useMemo(() => {
    const list = cues || [];
    const exact = list.find((c) => relTime >= c.start && relTime <= c.end);
    if (exact) return exact;
    // Bridge tiny <150ms gaps between consecutive spoken cues so subtitles never blink out
    return list.find((c) => relTime >= c.start - 0.05 && relTime <= c.end + 0.14) || null;
  }, [cues, relTime]);

  // Explicit non-collapsing viewport dimensions
  const frameClass =
    aspect === "9:16"
      ? "w-[270px] sm:w-[296px] aspect-[9/16] mx-auto shrink-0"
      : aspect === "1:1"
      ? "w-[310px] sm:w-[390px] aspect-square mx-auto shrink-0"
      : "w-full aspect-video";

  // Proper framing of 16:9 YouTube iframe inside 9:16 / 1:1 / 16:9 stage
  const iframeWrapperClass =
    aspect === "9:16" && reframeMode === "center"
      ? "absolute inset-y-0 left-1/2 -translate-x-1/2 h-full aspect-video"
      : aspect === "9:16" && reframeMode === "blur-bg"
      ? "absolute inset-x-0 top-1/2 -translate-y-1/2 w-full aspect-video z-10"
      : aspect === "1:1"
      ? "absolute inset-y-0 left-1/2 -translate-x-1/2 h-full aspect-video"
      : "absolute inset-0 w-full h-full";

  const uppercase = subtitleStyle?.uppercase ?? preset.uppercase;
  const primaryColor = subtitleStyle?.primaryColor || preset.primaryColor;
  const highlightColor = subtitleStyle?.highlightColor || preset.highlightColor;
  const yPercent = subtitleStyle?.yPercent ?? 76;
  const fontScale = (subtitleStyle?.fontSize || preset.fontSize) / 52;

  return (
    <div className="studio-panel rounded-2xl p-4 space-y-4">
      {/* Top Toolbar: Aspect Ratio, Reframe Mode & Creator Dub Audio Track */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center rounded-xl bg-[#07080A] p-1 border border-white/10">
          {[
            { id: "9:16", label: "9:16", icon: Smartphone },
            { id: "1:1", label: "1:1", icon: Square },
            { id: "16:9", label: "16:9", icon: Monitor },
          ].map((item) => {
            const Icon = item.icon;
            const active = aspect === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onAspectChange?.(item.id)}
                className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  active ? "text-[#07080A]" : "text-zinc-400 hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="aspectPill"
                    className="absolute inset-0 rounded-lg bg-[#C8FF00]"
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {aspect === "9:16" && (
            <div className="inline-flex items-center gap-1 rounded-xl bg-[#07080A] p-1 border border-white/10 text-xs">
              {[
                { id: "center", label: "Center Crop" },
                { id: "blur-bg", label: "Split Blur" },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onReframeModeChange?.(mode.id)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                    reframeMode === mode.id
                      ? "bg-white/12 text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          )}

          {/* Creator Uploaded Dub / Audio Track Selector */}
          {audioTracks.length > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#07080A] border border-white/10 px-2.5 py-1.5 text-xs">
              <Languages className="h-3.5 w-3.5 text-[#C8FF00] shrink-0" />
              <select
                value={selectedAudioLang || defaultTrack?.language || ""}
                onChange={(e) => {
                  setDubLoading(true);
                  onAudioLangChange?.(e.target.value);
                }}
                aria-label="Select creator audio dub language"
                className="bg-transparent text-xs font-mono text-zinc-200 focus:outline-none cursor-pointer"
              >
                {audioTracks.map((tr) => (
                  <option key={tr.id} value={tr.language} className="bg-[#0E1015] text-white">
                    Audio: {tr.displayName}
                    {tr.isOriginal ? " (Original)" : tr.isDubbed ? " (Dub)" : ""}
                  </option>
                ))}
              </select>
              {dubLoading && isCustomDubActive && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#C8FF00] animate-pulse" />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Synced Hidden Audio Element for Creator Dubbed Tracks */}
      {isCustomDubActive && (
        <audio
          ref={dubAudioRef}
          src={`/api/audio-stream?videoId=${encodeURIComponent(videoId)}&lang=${encodeURIComponent(
            selectedAudioLang
          )}`}
          preload="auto"
          onCanPlay={() => setDubLoading(false)}
          onWaiting={() => setDubLoading(true)}
        />
      )}

      {/* Video Stage */}
      <div className="relative rounded-xl bg-[#050608] border border-white/10 p-4 flex items-center justify-center overflow-hidden">
        <div
          className={`relative overflow-hidden rounded-xl bg-black shadow-2xl ring-1 ring-white/15 ${frameClass}`}
        >
          {/* Video Thumbnail Backdrop (visible while player loads or behind Split-Blur) */}
          <div
            className={`absolute inset-0 bg-cover bg-center pointer-events-none ${
              aspect === "9:16" && reframeMode === "blur-bg"
                ? "scale-125 blur-2xl opacity-55"
                : "opacity-35"
            }`}
            style={{
              backgroundImage: `url(https://i.ytimg.com/vi/${videoId}/hqdefault.jpg)`,
            }}
          />

          {/* Imperative YouTube IFrame Mount */}
          <div className={`${iframeWrapperClass} [&_iframe]:w-full [&_iframe]:h-full`}>
            <div ref={mountContainerRef} className="w-full h-full" />
          </div>

          {embedError && (
            <div className="absolute inset-x-3 top-10 z-30 rounded-xl bg-black/85 border border-amber-400/40 p-2.5 text-[11px] text-amber-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                YouTube blocked embedded preview for this video, but subtitle timing &amp; FFmpeg
                MP4 export still work.
              </span>
            </div>
          )}

          {/* Live Animated Kinetic Subtitles Overlay */}
          <div
            style={{ top: `${yPercent}%` }}
            className="pointer-events-none absolute inset-x-3 -translate-y-1/2 z-20 flex justify-center text-center"
          >
            <AnimatePresence mode="wait">
              {activeCue && (
                <motion.div
                  key={activeCue.id}
                  initial={{ opacity: 0, y: 6, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  transition={{ duration: 0.12 }}
                  style={{
                    fontFamily:
                      preset.id === "editorial"
                        ? "var(--font-serif-editorial)"
                        : preset.id === "terminal"
                        ? "var(--font-jetbrains)"
                        : "var(--font-jakarta)",
                    fontSize: `${Math.max(15, Math.round(21 * fontScale))}px`,
                  }}
                  className={`px-3 py-1.5 rounded-xl leading-tight tracking-tight ${
                    preset.id === "broadcast"
                      ? "bg-black/75 backdrop-blur-md border border-white/15"
                      : preset.id === "terminal"
                      ? "bg-[#07080A]/85 border border-sky-400/30"
                      : ""
                  }`}
                >
                  <span className="inline-flex flex-wrap justify-center gap-x-1.5 gap-y-0.5 font-extrabold drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)]">
                    {(activeCue.words || []).map((word, idx) => {
                      const isSpoken = relTime >= word.start && relTime <= word.end + 0.08;
                      const label = uppercase ? word.text.toUpperCase() : word.text;
                      return (
                        <span
                          key={`${activeCue.id}-${idx}`}
                          style={{
                            color: isSpoken ? highlightColor : primaryColor,
                            transform: isSpoken ? "scale(1.08)" : "scale(1)",
                            textShadow: "0 2px 8px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,1)",
                          }}
                          className={`inline-block transition-transform duration-75 ${
                            preset.id === "editorial" ? "italic font-normal" : ""
                          }`}
                        >
                          {label}
                        </span>
                      );
                    })}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Safe Zone Corner Telemetry */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-mono text-zinc-300 backdrop-blur-sm border border-white/10">
            <Sparkles className="h-2.5 w-2.5 text-[#C8FF00]" />
            <span>{aspect} PREVIEW</span>
            {isCustomDubActive && (
              <span className="text-[#C8FF00] font-bold">· {selectedAudioLang.toUpperCase()} DUB</span>
            )}
          </div>
        </div>
      </div>

      {/* Transport Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!playerReady}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FF4522] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 transition cursor-pointer"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? "Pause" : "Play Clip"}
          </button>

          <button
            type="button"
            onClick={() => {
              playerRef.current?.seekTo(clipStart, true);
              if (dubAudioRef.current && isCustomDubActive) {
                dubAudioRef.current.currentTime = clipStart;
              }
              onTimeUpdate?.(clipStart);
            }}
            className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
            title="Restart clip"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
            title={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setLoopClip((v) => !v)}
            className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-mono transition cursor-pointer ${
              loopClip
                ? "border-[#C8FF00]/40 bg-[#C8FF00]/10 text-[#C8FF00]"
                : "border-white/10 bg-white/5 text-zinc-400"
            }`}
          >
            LOOP {loopClip ? "ON" : "OFF"}
          </button>
        </div>

        <div className="font-mono text-xs text-zinc-300">
          <span className="text-white font-semibold">{formatTimecode(relTime, true)}</span>
          <span className="text-zinc-500"> / {formatTimecode(clipDuration, true)}</span>
        </div>
      </div>
    </div>
  );
}
