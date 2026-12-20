import { NextResponse } from "next/server";
import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs/promises";
import { createReadStream } from "fs";
import os from "os";
import path from "path";
import ffmpegPath from "ffmpeg-static";
import { generateASS, generateSRT, generateVTT, SUBTITLE_PRESETS } from "@/lib/subtitle-formatter";
import { downloadClipSegment } from "@/lib/youtube-engine";

// Persist active export jobs across Next.js hot reloads
const jobs = globalThis.__clipshotExportJobs || new Map();
globalThis.__clipshotExportJobs = jobs;

function cleanupExpiredJobs() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (now - job.createdAt > 15 * 60 * 1000) {
      if (job.tempDir) {
        fs.rm(job.tempDir, { recursive: true, force: true }).catch(() => {});
      }
      jobs.delete(id);
    }
  }
}

function parseFfmpegTimeSeconds(line) {
  const m = line.match(/time=(\d{2}):(\d{2}):(\d{2}\.\d+)/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function runFfmpegJob(bin, args, cwd, duration, onProgress) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stderr = "";
    proc.stderr?.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
      const t = parseFfmpegTimeSeconds(text);
      if (t !== null && duration > 0) {
        const pct = Math.min(98, Math.max(52, Math.round((t / duration) * 46) + 52));
        onProgress?.(pct);
      }
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve({ stderr });
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-500)}`));
    });
  });
}

function buildVideoFilter(aspect, reframeMode, duration, quality = "1080p") {
  const is1080 = quality !== "720p";
  const wVert = is1080 ? 1080 : 720;
  const hVert = is1080 ? 1920 : 1280;
  const wWide = is1080 ? 1920 : 1280;
  const hWide = is1080 ? 1080 : 720;

  const fadeOutStart = Math.max(0.5, duration - 0.35).toFixed(2);
  const grade = "eq=contrast=1.04:saturation=1.06";
  const fades = `fade=t=in:st=0:d=0.25,fade=t=out:st=${fadeOutStart}:d=0.35`;

  if (aspect === "9:16") {
    if (reframeMode === "blur-bg") {
      // Blur on a tiny 180x320 buffer then bilinear upscale to 1080x1920 / 720x1280 for fast HD render
      return `[0:v]split=2[bg][fg];[bg]scale=180:320:force_original_aspect_ratio=increase,crop=180:320,boxblur=6:2,eq=brightness=-0.12,scale=${wVert}:${hVert}:flags=bilinear[bgb];[fg]scale=${wVert}:-2[fgp];[bgb][fgp]overlay=(W-w)/2:(H-h)/2,${grade},${fades},ass=subtitles.ass[vout]`;
    }
    return `[0:v]scale=-2:${hVert},crop=${wVert}:${hVert}:(iw-${wVert})/2:0,${grade},${fades},ass=subtitles.ass[vout]`;
  }

  if (aspect === "1:1") {
    return `[0:v]scale=-2:${wVert},crop=${wVert}:${wVert}:(iw-${wVert})/2:0,${grade},${fades},ass=subtitles.ass[vout]`;
  }

  return `[0:v]scale=${wWide}:${hWide}:force_original_aspect_ratio=decrease,pad=${wWide}:${hWide}:(ow-iw)/2:(oh-ih)/2,${grade},${fades},ass=subtitles.ass[vout]`;
}

async function processMp4Job(jobId, payload) {
  const job = jobs.get(jobId);
  if (!job) return;

  try {
    const { videoId, start, duration, aspect, reframeMode, assContent, audioLang, quality } = payload;

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipshot-"));
    job.tempDir = tempDir;

    const srcPath = path.join(tempDir, "source.mp4");
    const assPath = path.join(tempDir, "subtitles.ass");
    const outPath = path.join(tempDir, "output.mp4");
    await fs.writeFile(assPath, assContent, "utf8");

    job.stage = `Downloading ${quality} clip segment...`;
    job.progress = 8;

    await downloadClipSegment({
      videoId,
      start,
      end: Number(start) + Number(duration),
      audioLang,
      quality,
      ffmpegPath,
      outPath: srcPath,
      onProgress: (pct) => {
        job.progress = pct;
      },
    });

    job.stage = `Rendering ${quality} ${aspect} + burning subtitles...`;
    job.progress = 52;

    const vFilter = buildVideoFilter(aspect, reframeMode, duration, quality);
    const durStr = Number(duration).toFixed(2);
    const fadeAudioOut = Math.max(0.4, duration - 0.25).toFixed(2);

    const ffArgs = [
      "-y",
      "-i",
      srcPath,
      "-t",
      durStr,
      "-filter_complex",
      vFilter,
      "-map",
      "[vout]",
      "-map",
      "0:a?",
      "-af",
      `dynaudnorm=f=150:g=15,afade=t=in:st=0:d=0.15,afade=t=out:st=${fadeAudioOut}:d=0.25`,
      "-r",
      "30",
      "-c:v",
      "libx264",
      "-preset",
      "superfast",
      "-crf",
      "22",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      outPath,
    ];

    await runFfmpegJob(ffmpegPath, ffArgs, tempDir, duration, (pct) => {
      job.progress = pct;
    });

    const stat = await fs.stat(outPath);
    job.outPath = outPath;
    job.fileSize = stat.size;
    job.progress = 100;
    job.stage = "Ready to download";
    job.status = "done";
  } catch (err) {
    job.status = "error";
    job.error = err?.message || "MP4 rendering failed.";
    if (job.tempDir) {
      await fs.rm(job.tempDir, { recursive: true, force: true }).catch(() => {});
      job.tempDir = null;
    }
  }
}

export async function GET(request) {
  cleanupExpiredJobs();
  const jobId = request.nextUrl.searchParams.get("jobId");
  const download = request.nextUrl.searchParams.get("download") === "1";

  if (!jobId) {
    return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
  }

  const job = jobs.get(jobId);
  if (!job) {
    return NextResponse.json({ error: "Export job expired or not found." }, { status: 404 });
  }

  if (!download) {
    return NextResponse.json({
      jobId,
      status: job.status,
      progress: job.progress,
      stage: job.stage,
      error: job.error || null,
    });
  }

  if (job.status !== "done" || !job.outPath) {
    return NextResponse.json({ error: "Clip is not ready yet." }, { status: 409 });
  }

  const stream = createReadStream(job.outPath);
  const webStream = new ReadableStream({
    start(controller) {
      stream.on("data", (chunk) => controller.enqueue(chunk));
      stream.on("end", () => {
        controller.close();
        if (job.tempDir) {
          fs.rm(job.tempDir, { recursive: true, force: true }).catch(() => {});
        }
        jobs.delete(jobId);
      });
      stream.on("error", (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });

  return new NextResponse(webStream, {
    headers: {
      "Content-Type": "video/mp4",
      "Content-Disposition": `attachment; filename="${job.filename}"`,
      "Content-Length": String(job.fileSize),
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request) {
  cleanupExpiredJobs();
  try {
    const body = await request.json();
    const {
      videoId,
      start = 0,
      end = 30,
      aspect = "9:16",
      reframeMode = "center",
      format = "mp4",
      cues = [],
      subtitleStyle = {},
      title = "clipshot-clip",
      audioLang = "",
      quality = "1080p",
    } = body || {};

    const duration = Math.max(2, Math.min(180, Number(end) - Number(start)));
    const preset = SUBTITLE_PRESETS[subtitleStyle.presetId] || SUBTITLE_PRESETS.kinetic;
    const uppercase = subtitleStyle.uppercase ?? preset.uppercase;

    if (format === "srt") {
      const srt = generateSRT(cues, uppercase);
      return new NextResponse(srt, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${videoId || "clip"}.srt"`,
        },
      });
    }

    if (format === "vtt") {
      const vtt = generateVTT(cues, uppercase);
      return new NextResponse(vtt, {
        headers: {
          "Content-Type": "text/vtt; charset=utf-8",
          "Content-Disposition": `attachment; filename="${videoId || "clip"}.vtt"`,
        },
      });
    }

    const assContent = generateASS(cues, {
      presetId: preset.id,
      aspect,
      quality,
      yPercent: subtitleStyle.yPercent ?? 76,
      uppercase,
      primaryColor: subtitleStyle.primaryColor || preset.primaryColor,
      highlightColor: subtitleStyle.highlightColor || preset.highlightColor,
      fontSize: subtitleStyle.fontSize || preset.fontSize,
    });

    if (format === "ass") {
      return new NextResponse(assContent, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${videoId || "clip"}.ass"`,
        },
      });
    }

    if (!videoId) {
      return NextResponse.json({ error: "Missing videoId for MP4 export." }, { status: 400 });
    }
    if (!ffmpegPath) {
      return NextResponse.json({ error: "FFmpeg binary not available on server." }, { status: 500 });
    }

    const jobId = crypto.randomUUID();
    const safeName = (title || videoId).replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 40);
    jobs.set(jobId, {
      id: jobId,
      status: "processing",
      progress: 4,
      stage: "Starting FFmpeg render job...",
      filename: `clipshot-${safeName}.mp4`,
      createdAt: Date.now(),
      tempDir: null,
      outPath: null,
      fileSize: 0,
      error: null,
    });

    // Run FFmpeg in background so HTTP POST returns immediately with zero timeout risk
    processMp4Job(jobId, {
      videoId,
      start,
      duration,
      aspect,
      reframeMode,
      assContent,
      audioLang,
      quality,
    });

    return NextResponse.json({ jobId, status: "processing" }, { status: 202 });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Clip export failed." },
      { status: 500 }
    );
  }
}
