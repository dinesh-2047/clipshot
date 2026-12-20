"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Loader2, Play, Radio } from "lucide-react";
import RetentionHorizon from "./RetentionHorizon";

export default function HeroDeck({
  urlInput,
  onUrlChange,
  clipLength,
  onClipLengthChange,
  onAnalyze,
  loading,
  error,
}) {
  const [trending, setTrending] = useState([]);

  useEffect(() => {
    fetch("/api/trending")
      .then((r) => r.json())
      .then((d) => setTrending(d.items || []))
      .catch(() => {});
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    onAnalyze(urlInput);
  };

  return (
    <section className="relative overflow-hidden">
      {/* Subtle Live Retention Wave Horizon */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 opacity-80">
        <RetentionHorizon />
      </div>

      <div className="relative z-10 mx-auto max-w-[960px] px-4 sm:px-6 pt-16 sm:pt-24 pb-20 flex flex-col items-center text-center">
        {/* Editorial Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="text-4xl sm:text-6xl lg:text-[4.25rem] font-extrabold tracking-[-0.04em] leading-[1.02] text-white"
        >
          Turn traffic spikes
          <br />
          into <span className="text-[#C8FF00]">ready clips.</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="mt-5 max-w-xl text-sm sm:text-base text-zinc-400"
        >
          Drop any YouTube video or live link. ClipShot finds the most replayed moments, syncs
          dubbed audio &amp; subtitles, and cuts clean 9:16 exports.
        </motion.p>

        {/* Centered Command Intake Console */}
        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          className="mt-9 w-full max-w-2xl space-y-3"
        >
          <div className="studio-panel rounded-2xl p-2 flex flex-col sm:flex-row gap-2 focus-within:border-[#C8FF00]/65 transition-colors">
            <div className="flex-1 flex items-center gap-3 px-3.5">
              <Radio className="h-4 w-4 text-[#FF4522] shrink-0" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => onUrlChange(e.target.value)}
                placeholder="Paste YouTube video or live URL..."
                className="w-full bg-transparent py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !urlInput.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF4522] px-6 py-3 text-xs sm:text-sm font-bold text-white hover:brightness-110 disabled:opacity-45 transition cursor-pointer shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  Clip Video
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>

          {/* Minimal Clip Window Dial */}
          <div className="flex items-center justify-center gap-3">
            <div className="inline-flex rounded-xl bg-[#0D0F14]/90 border border-white/10 p-1">
              {[
                { id: "short", label: "30s Shorts" },
                { id: "medium", label: "50s Mid" },
                { id: "long", label: "75s Deep" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onClipLengthChange(opt.id)}
                  className={`rounded-lg px-3 py-1 text-[11px] font-mono transition cursor-pointer ${
                    clipLength === opt.id
                      ? "bg-white/12 text-[#C8FF00] font-semibold"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </motion.form>

        {error && (
          <div className="mt-4 w-full max-w-2xl rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200 text-left">
            {error}
          </div>
        )}

        {/* Trending Filmstrip Selector */}
        {trending.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="mt-12 w-full max-w-3xl"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {trending.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    onUrlChange(item.url);
                    onAnalyze(item.url);
                  }}
                  className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#0B0D12] text-left hover:border-[#C8FF00]/50 hover:-translate-y-0.5 transition-all cursor-pointer"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover opacity-85 group-hover:opacity-100 group-hover:scale-105 transition duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                    <div className="absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 border border-white/15 text-white group-hover:bg-[#FF4522] group-hover:border-[#FF4522] transition">
                      <Play className="h-3 w-3 fill-current ml-0.5" />
                    </div>
                    <div className="absolute inset-x-3 bottom-2.5">
                      <p className="text-xs font-semibold text-white line-clamp-1">
                        {item.title}
                      </p>
                      <p className="text-[10px] font-mono text-zinc-400 truncate">
                        {item.channelTitle}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
}
