import Link from "next/link";
import { ArrowLeft, Scissors, Star, Flame, Radio, Captions, Film, Code2 } from "lucide-react";

const GITHUB_URL = process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com";

export const metadata = {
  title: "Docs — ClipShot",
  description: "Architecture, YouTube API v3 signals, subtitle engine, and free local export documentation for ClipShot.",
};

export default function DocsPage() {
  return (
    <div className="min-h-screen studio-grid-bg flex flex-col">
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#07080A]/85 backdrop-blur-xl">
        <div className="mx-auto max-w-[1100px] px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF4522] text-white">
              <Scissors className="h-4 w-4" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-white">ClipShot</span>
            <span className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">
              DOCS
            </span>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/25 hover:text-white transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Studio
            </Link>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="group inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white hover:border-[#C8FF00]/60 hover:bg-[#C8FF00]/10 transition"
            >
              <Star className="h-3.5 w-3.5 text-[#C8FF00] group-hover:fill-[#C8FF00] transition" />
              <span>Star on GitHub</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1100px] w-full px-4 sm:px-6 py-12 space-y-8">
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-[#C8FF00]">
            Documentation
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            How ClipShot Works
          </h1>
          <p className="max-w-2xl text-sm text-zinc-400 leading-relaxed">
            ClipShot turns any YouTube video or live stream into vertical 9:16, 1:1, or 16:9 clips
            with word-level kinetic subtitles using free YouTube APIs and local FFmpeg rendering.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="studio-panel rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Flame className="h-4 w-4 text-[#FF4522]" />
              Traffic &amp; Retention Detection
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Every candidate clip is scored (0–100) by combining four signals: YouTube{" "}
              <code className="text-zinc-200">Most Replayed</code> retention curve peaks,{" "}
              <code className="text-zinc-200">commentThreads</code> timestamp clusters weighted by
              likes, transcript hook &amp; speech cadence analysis, and live chat burst velocity.
            </p>
          </div>

          <div className="studio-panel rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Radio className="h-4 w-4 text-[#C8FF00]" />
              Supported YouTube &amp; Live Links
            </div>
            <ul className="text-xs text-zinc-400 space-y-1 font-mono">
              <li>• youtube.com/watch?v=VIDEO_ID</li>
              <li>• youtu.be/VIDEO_ID</li>
              <li>• youtube.com/shorts/VIDEO_ID</li>
              <li>• youtube.com/live/VIDEO_ID</li>
              <li>• youtube.com/@channel/live</li>
            </ul>
          </div>

          <div className="studio-panel rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Captions className="h-4 w-4 text-[#C8FF00]" />
              Kinetic Subtitles &amp; Editing
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Extracts word-level <code className="text-zinc-200">json3</code> timedtext captions
              (with XML fallback), snaps cuts to clean sentence endings, syncs 60fps preview
              overlays via the YouTube IFrame Player API, and lets you edit any caption line inline.
            </p>
          </div>

          <div className="studio-panel rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Film className="h-4 w-4 text-[#FF4522]" />
              Free FFmpeg MP4 &amp; Subtitle Export
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Uses <code className="text-zinc-200">yt-dlp</code> +{" "}
              <code className="text-zinc-200">ffmpeg-static</code> on the server to cut the clip,
              apply 9:16 Split-Blur or Center Crop reframing, normalize audio loudness, and burn in
              styled <code className="text-zinc-200">.ass</code> karaoke subtitles — or download{" "}
              <code className="text-zinc-200">.srt</code>, <code className="text-zinc-200">.vtt</code>,
              and <code className="text-zinc-200">.ass</code> directly.
            </p>
          </div>
        </div>

        <div className="studio-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Code2 className="h-4 w-4 text-[#C8FF00]" />
            Environment Configuration (.env)
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Configure your free Google Cloud YouTube Data API v3 key in{" "}
            <code className="text-zinc-200">.env</code> to enable official metadata, comment
            timestamp mining, live chat velocity polling, and live US trending radar.
          </p>
          <pre className="rounded-xl bg-[#07080A] border border-white/10 p-3.5 text-xs font-mono text-zinc-300 overflow-x-auto">
{`YOUTUBE_API_KEY=your_youtube_data_api_v3_key
NEXT_PUBLIC_GITHUB_URL=https://github.com/your-username/clipshot`}
          </pre>
        </div>
      </main>
    </div>
  );
}

