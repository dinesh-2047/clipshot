"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Scissors, Star, BookOpen } from "lucide-react";
import HeroDeck from "@/components/HeroDeck";
import StudioWorkspace from "@/components/StudioWorkspace";

const GITHUB_URL = process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com";

export default function Home() {
  const [urlInput, setUrlInput] = useState("");
  const [clipLength, setClipLength] = useState("short");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState(null);

  const handleAnalyze = async (targetUrl) => {
    const clean = (targetUrl || urlInput).trim();
    if (!clean) return;

    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: clean,
          clipLength,
          maxClips: 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not analyze this YouTube video.");
      }
      setAnalysis(data);
    } catch (err) {
      setError(err.message || "Analysis failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen studio-grid-bg flex flex-col">
      {/* Minimal Studio Header */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#07080A]/85 backdrop-blur-xl">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setAnalysis(null)}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF4522] text-white shadow-[0_0_20px_-4px_rgba(255,69,34,0.7)] group-hover:scale-105 transition">
              <Scissors className="h-4 w-4" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-white">
              ClipShot
            </span>
          </button>

          <nav className="flex items-center gap-2.5">
            <Link
              href="/docs"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/25 hover:text-white transition"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Docs</span>
            </Link>

            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="group inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white hover:border-[#C8FF00]/60 hover:bg-[#C8FF00]/10 transition"
            >
              <Star className="h-3.5 w-3.5 text-[#C8FF00] transition-transform group-hover:scale-110 group-hover:fill-[#C8FF00]" />
              <span>Star on GitHub</span>
            </a>
          </nav>
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 flex flex-col justify-center">
        <AnimatePresence mode="wait">
          {!analysis ? (
            <motion.div
              key="hero"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
            >
              <HeroDeck
                urlInput={urlInput}
                onUrlChange={setUrlInput}
                clipLength={clipLength}
                onClipLengthChange={setClipLength}
                onAnalyze={handleAnalyze}
                loading={loading}
                error={error}
              />
            </motion.div>
          ) : (
            <div className="pt-4">
              <StudioWorkspace
                key={analysis.video.id}
                analysis={analysis}
                onReset={() => setAnalysis(null)}
              />
            </div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
