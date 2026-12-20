/**
 * ClipShot YouTube Engine (100% Free)
 *
 * Combines:
 *  - Official YouTube Data API v3 (videos, commentThreads, liveChat/messages, trending)
 *  - Free YouTube Watch Page + Innertube (youtubei.js) extraction for:
 *      * Most Replayed Retention Heatmap (MARKER_TYPE_HEATMAP / heatMarkerRenderer)
 *      * Word-level JSON3 Captions & Multi-Language Subtitle Tracks
 *      * Creator-Uploaded Multi-Language Dubbed Audio Tracks
 *      * Chapters & Live Broadcast status
 *      * Direct video/audio streams via yt-dlp + youtubei.js for FFmpeg clipping
 */

import { spawn } from "child_process";
import { Innertube } from "youtubei.js";
import { parseIsoDuration } from "./youtube-url";

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
};

let innertubePromise = null;

async function getInnertube() {
  if (!innertubePromise) {
    innertubePromise = Innertube.create({ generate_session_locally: true }).catch((err) => {
      innertubePromise = null;
      throw err;
    });
  }
  return innertubePromise;
}

function runCommandStdout(bin, args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(new Error(`${bin} timed out`));
    }, timeoutMs);
    proc.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    proc.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    proc.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr || `${bin} exited with code ${code}`));
    });
  });
}

function decodeHtmlEntities(str = "") {
  return str
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, " ")
    .trim();
}

export async function resolveLiveChannelUrl(url) {
  const res = await fetch(url, { headers: BROWSER_HEADERS, redirect: "follow" });
  const html = await res.text();
  const canonicalMatch = html.match(
    /<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})"/
  );
  if (canonicalMatch?.[1]) return canonicalMatch[1];

  const vidMatch = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
  if (vidMatch?.[1]) return vidMatch[1];

  throw new Error("This channel does not appear to have an active live stream right now.");
}

async function fetchOfficialYouTubeApi(videoId, apiKey) {
  if (!apiKey) return { enabled: false };

  const videoUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics,liveStreamingDetails&id=${encodeURIComponent(
    videoId
  )}&key=${encodeURIComponent(apiKey)}`;

  const vRes = await fetch(videoUrl);
  const vJson = await vRes.json();

  if (!vRes.ok || vJson.error) {
    return {
      enabled: false,
      error: vJson.error?.message || `YouTube Data API returned ${vRes.status}`,
    };
  }

  const item = vJson.items?.[0];
  if (!item) {
    return { enabled: false, error: "Video not found via YouTube Data API v3." };
  }

  const snippet = item.snippet || {};
  const stats = item.statistics || {};
  const live = item.liveStreamingDetails || null;
  const durationSeconds = parseIsoDuration(item.contentDetails?.duration);

  let comments = [];
  try {
    const cUrl = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(
      videoId
    )}&order=relevance&maxResults=100&textFormat=plainText&key=${encodeURIComponent(apiKey)}`;
    const cRes = await fetch(cUrl);
    if (cRes.ok) {
      const cJson = await cRes.json();
      comments = (cJson.items || []).map((thread) => {
        const top = thread.snippet?.topLevelComment?.snippet || {};
        return {
          author: top.authorDisplayName || "Viewer",
          text: top.textDisplay || "",
          likeCount: Number(top.likeCount || 0),
          replyCount: Number(thread.snippet?.totalReplyCount || 0),
          publishedAt: top.publishedAt || null,
        };
      });
    }
  } catch {
    // Comments may be disabled
  }

  return {
    enabled: true,
    metadata: {
      title: snippet.title,
      description: snippet.description || "",
      channelTitle: snippet.channelTitle,
      channelId: snippet.channelId,
      publishedAt: snippet.publishedAt,
      tags: snippet.tags || [],
      thumbnail:
        snippet.thumbnails?.maxres?.url ||
        snippet.thumbnails?.high?.url ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      duration: durationSeconds,
      viewCount: Number(stats.viewCount || 0),
      likeCount: Number(stats.likeCount || 0),
      commentCount: Number(stats.commentCount || 0),
      liveBroadcastContent: snippet.liveBroadcastContent || "none",
      isLive: snippet.liveBroadcastContent === "live",
    },
    liveDetails: live
      ? {
          actualStartTime: live.actualStartTime || null,
          concurrentViewers: live.concurrentViewers ? Number(live.concurrentViewers) : null,
          activeLiveChatId: live.activeLiveChatId || null,
        }
      : null,
    comments,
  };
}

function parseWatchHtmlSignals(html) {
  const heatmap = [];

  const modernMatch = html.match(/"markerType":"MARKER_TYPE_HEATMAP","markers":(\[[\s\S]*?\])\s*[,}]/);
  if (modernMatch?.[1]) {
    try {
      const markers = JSON.parse(modernMatch[1]);
      for (const m of markers) {
        const startMs = Number(m.startMillis ?? m.timeRangeStartMillis ?? 0);
        const durMs = Number(m.durationMillis ?? m.markerDurationMillis ?? 1000);
        const intensity = Number(m.intensityScoreNormalized ?? 0);
        heatmap.push({
          start: Number((startMs / 1000).toFixed(2)),
          end: Number(((startMs + durMs) / 1000).toFixed(2)),
          intensity: Math.min(1, Math.max(0, intensity)),
        });
      }
    } catch {
      // Fall through
    }
  }

  if (heatmap.length === 0) {
    const heatRegex =
      /"heatMarkerRenderer":\{[^}]*?"timeRangeStartMillis":(\d+)[^}]*?"markerDurationMillis":(\d+)[^}]*?"intensityScoreNormalized":([0-9.]+)[^}]*?\}/g;
    let match;
    while ((match = heatRegex.exec(html)) !== null) {
      const startMs = Number(match[1]);
      const durMs = Number(match[2]);
      const intensity = Number(match[3]);
      heatmap.push({
        start: Number((startMs / 1000).toFixed(2)),
        end: Number(((startMs + durMs) / 1000).toFixed(2)),
        intensity: Math.min(1, Math.max(0, intensity)),
      });
    }
  }

  let captionTracks = [];
  const capMatch = html.match(/"captionTracks":(\[[\s\S]*?\])\s*,\s*"audioTracks"/);
  if (capMatch?.[1]) {
    try {
      captionTracks = JSON.parse(capMatch[1]);
    } catch {
      captionTracks = [];
    }
  }

  return { heatmap, captionTracks };
}

function normalizeCaptionTracks(rawTracks = []) {
  const seen = new Set();
  const normalized = [];
  for (const t of rawTracks || []) {
    const languageCode = t.languageCode || t.language_code;
    const baseUrl = t.baseUrl || t.base_url;
    if (!languageCode || !baseUrl) continue;
    const isAutoGenerated = t.kind === "asr";
    const id = `${languageCode}${isAutoGenerated ? "-asr" : ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const label =
      t.name?.simpleText ||
      t.name?.text ||
      t.name?.runs?.[0]?.text ||
      languageCode.toUpperCase();
    normalized.push({
      id,
      languageCode,
      name: label,
      isAutoGenerated,
      baseUrl,
    });
  }
  return normalized;
}

function normalizeAudioTracks(adaptiveFormats = []) {
  const seen = new Set();
  const tracks = [];

  for (const f of adaptiveFormats || []) {
    if (!f.has_audio) continue;
    const lang = f.language || f.audio_track?.id?.split(".")[0];
    if (!lang) continue;
    if (seen.has(lang)) continue;
    seen.add(lang);

    const displayName = f.audio_track?.display_name || lang.toUpperCase();
    const isDefault = Boolean(f.audio_track?.audio_is_default);
    const isOriginal = Boolean(f.is_original);
    const isDubbed = Boolean(f.is_dubbed);

    tracks.push({
      id: f.audio_track?.id || lang,
      language: lang,
      displayName,
      isDefault,
      isOriginal,
      isDubbed,
    });
  }

  tracks.sort((a, b) => {
    if (a.isOriginal !== b.isOriginal) return a.isOriginal ? -1 : 1;
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return a.displayName.localeCompare(b.displayName);
  });

  return tracks;
}

/**
 * Fetches and parses a specific YouTube timedtext track (optionally translated via &tlang=).
 */
export async function fetchTranscriptFromUrl(baseUrl, translateTo = "") {
  if (!baseUrl) return { segments: [] };

  let targetUrl = baseUrl;
  if (translateTo) {
    targetUrl = targetUrl.includes("tlang=")
      ? targetUrl.replace(/tlang=[^&]+/, `tlang=${encodeURIComponent(translateTo)}`)
      : `${targetUrl}&tlang=${encodeURIComponent(translateTo)}`;
  }

  // 1. JSON3 format (carries word-level tOffsetMs)
  try {
    const jsonUrl = targetUrl.includes("fmt=")
      ? targetUrl.replace(/fmt=[^&]+/, "fmt=json3")
      : `${targetUrl}&fmt=json3`;
    const res = await fetch(jsonUrl, { headers: BROWSER_HEADERS });
    const ct = res.headers.get("content-type") || "";
    if (res.ok && !ct.includes("text/html")) {
      const data = await res.json();

      // Step 1: Collect raw non-empty events & deduplicate YouTube's dual-pPenId shadow clones
      const rawEvents = [];
      const seenKeys = new Set();

      for (const ev of data.events || []) {
        if (!Array.isArray(ev.segs) || ev.tStartMs === undefined) continue;
        const textJoined = decodeHtmlEntities(ev.segs.map((s) => s.utf8 || "").join(" "));
        if (!textJoined) continue;

        const dedupKey = `${ev.tStartMs}:${textJoined}`;
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);

        rawEvents.push({
          tStartMs: ev.tStartMs,
          dDurationMs: ev.dDurationMs || 2500,
          segs: ev.segs,
          text: textJoined,
        });
      }

      rawEvents.sort((a, b) => a.tStartMs - b.tStartMs);

      // Step 2: Build non-overlapping segments with accurate word-level timings
      const segments = [];
      for (let eIdx = 0; eIdx < rawEvents.length; eIdx++) {
        const ev = rawEvents[eIdx];
        const nextEv = rawEvents[eIdx + 1];
        const start = Number((ev.tStartMs / 1000).toFixed(3));
        const rawEnd = start + Math.max(0.35, ev.dDurationMs / 1000);
        const nextStart = nextEv ? Number((nextEv.tStartMs / 1000).toFixed(3)) : rawEnd;
        const end = Number(
          Math.max(start + 0.12, nextEv && nextStart > start ? Math.min(rawEnd, nextStart) : rawEnd).toFixed(3)
        );

        const hasWordOffsets = ev.segs.some((s) => typeof s.tOffsetMs === "number" && s.tOffsetMs > 0);
        const words = [];

        if (hasWordOffsets) {
          // ASR/karaoke track: each seg carries its exact tOffsetMs
          const timedTokens = [];
          for (const seg of ev.segs) {
            const cleanSeg = decodeHtmlEntities(seg.utf8 || "");
            if (!cleanSeg) continue;
            const segTime = start + (seg.tOffsetMs || 0) / 1000;
            const parts = cleanSeg.split(/\s+/).filter(Boolean);
            for (const part of parts) {
              timedTokens.push({ text: part, rawStart: Math.min(end - 0.05, Math.max(start, segTime)) });
            }
          }

          for (let i = 0; i < timedTokens.length; i++) {
            const tok = timedTokens[i];
            const nextTok = timedTokens[i + 1];
            const wStart = Number(tok.rawStart.toFixed(3));
            const nextBound = nextTok ? nextTok.rawStart : end;
            const wEnd = Number(Math.max(wStart + 0.06, Math.min(end, nextBound)).toFixed(3));
            words.push({ text: tok.text, start: wStart, end: wEnd });
          }
        } else {
          // Manual caption track: distribute words proportionally by character weight across [start, end]
          const tokens = ev.text.split(/\s+/).filter(Boolean);
          const weights = tokens.map((t) => Math.max(2, t.length));
          const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
          const span = Math.max(0.15, end - start);
          let cursor = start;
          for (let i = 0; i < tokens.length; i++) {
            const share = (weights[i] / totalWeight) * span;
            const wStart = Number(cursor.toFixed(3));
            const wEnd = Number(
              (i === tokens.length - 1 ? end : Math.max(wStart + 0.05, cursor + share)).toFixed(3)
            );
            words.push({ text: tokens[i], start: wStart, end: wEnd });
            cursor = wEnd;
          }
        }

        segments.push({ start, end, text: ev.text, words });
      }

      if (segments.length > 0) {
        return { segments };
      }
    }
  } catch {
    // Fallback to XML
  }

  // 2. Fallback to XML timedtext
  try {
    const res = await fetch(targetUrl, { headers: BROWSER_HEADERS });
    const ct = res.headers.get("content-type") || "";
    if (res.ok && !ct.includes("text/html")) {
      const xml = await res.text();
      const segRegex = /<text start="([0-9.]+)"(?:\s+dur="([0-9.]+)")?[^>]*>([\s\S]*?)<\/text>/g;
      const segments = [];
      let m;
      while ((m = segRegex.exec(xml)) !== null) {
        const start = Number(Number(m[1]).toFixed(3));
        const dur = Number(m[2] || 2.5);
        const text = decodeHtmlEntities(m[3].replace(/<[^>]+>/g, " "));
        if (text) {
          segments.push({ start, end: Number((start + dur).toFixed(3)), text });
        }
      }
      return { segments };
    }
  } catch {
    // No captions
  }

  return { segments: [] };
}

async function fetchDefaultTranscript(normalizedTracks = []) {
  if (!normalizedTracks.length) {
    return { segments: [], activeTrack: null };
  }
  const pick =
    normalizedTracks.find((t) => t.languageCode.startsWith("en") && !t.isAutoGenerated) ||
    normalizedTracks.find((t) => t.languageCode.startsWith("en")) ||
    normalizedTracks[0];

  const { segments } = await fetchTranscriptFromUrl(pick.baseUrl);
  return { segments, activeTrack: pick };
}

/**
 * Full video & live stream analysis combining YouTube Data API v3 + free extraction.
 */
export async function analyzeYouTubeVideo(videoId, customApiKey = "") {
  const apiKey = (customApiKey || process.env.YOUTUBE_API_KEY || "").trim();

  const [apiResult, watchHtml, innertubeInfo] = await Promise.all([
    fetchOfficialYouTubeApi(videoId, apiKey).catch((e) => ({ enabled: false, error: e.message })),
    fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: { ...BROWSER_HEADERS, Cookie: "CONSENT=YES+cb" },
    })
      .then((r) => r.text())
      .catch(() => ""),
    getInnertube()
      .then((yt) => yt.getInfo(videoId))
      .catch(() => null),
  ]);

  const htmlSignals = watchHtml ? parseWatchHtmlSignals(watchHtml) : { heatmap: [], captionTracks: [] };

  // Extract chapters from Innertube
  const chapters = [];
  const maps = innertubeInfo?.player_overlays?.decorated_player_bar?.player_bar?.markers_map || [];
  const chapterMap = maps.find((m) => m.marker_key === "DESCRIPTION_CHAPTERS");
  if (Array.isArray(chapterMap?.value?.chapters)) {
    const rawChapters = chapterMap.value.chapters;
    for (let i = 0; i < rawChapters.length; i++) {
      const ch = rawChapters[i];
      const start = Math.round((ch.time_range_start_millis || 0) / 1000);
      const nextStart = rawChapters[i + 1]
        ? Math.round((rawChapters[i + 1].time_range_start_millis || 0) / 1000)
        : null;
      chapters.push({
        title: ch.title?.text || `Chapter ${i + 1}`,
        start,
        end: nextStart,
      });
    }
  }

  const basic = innertubeInfo?.basic_info || {};
  const video = {
    id: videoId,
    title: apiResult.metadata?.title || basic.title || "YouTube Video",
    channelTitle: apiResult.metadata?.channelTitle || basic.author || "YouTube Creator",
    channelId: apiResult.metadata?.channelId || basic.channel_id || null,
    duration: apiResult.metadata?.duration || Number(basic.duration || 0),
    viewCount: apiResult.metadata?.viewCount || Number(basic.view_count || 0),
    likeCount: apiResult.metadata?.likeCount || Number(basic.like_count || 0),
    commentCount: apiResult.metadata?.commentCount || 0,
    publishedAt: apiResult.metadata?.publishedAt || null,
    tags: apiResult.metadata?.tags || basic.keywords || [],
    thumbnail:
      apiResult.metadata?.thumbnail ||
      basic.thumbnail?.[0]?.url ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    isLive: Boolean(apiResult.metadata?.isLive ?? basic.is_live),
    liveBroadcastContent: apiResult.metadata?.liveBroadcastContent || (basic.is_live ? "live" : "none"),
  };

  // Multi-language caption tracks + translation languages
  const rawCaptions =
    innertubeInfo?.captions?.caption_tracks?.length > 0
      ? innertubeInfo.captions.caption_tracks
      : htmlSignals.captionTracks;
  const captionTracks = normalizeCaptionTracks(rawCaptions);

  const translationLanguages = (innertubeInfo?.captions?.translation_languages || [])
    .map((tl) => ({
      languageCode: tl.language_code || tl.languageCode,
      name: tl.language_name?.text || tl.languageName?.simpleText || tl.language_code,
    }))
    .filter((tl) => tl.languageCode && tl.name);

  // Multi-language dubbed audio tracks uploaded by the creator
  const audioTracks = normalizeAudioTracks(innertubeInfo?.streaming_data?.adaptive_formats || []);

  const { segments, activeTrack } = await fetchDefaultTranscript(captionTracks);

  return {
    video,
    isLive: video.isLive,
    liveDetails: apiResult.liveDetails || null,
    apiStatus: {
      youtubeDataApiActive: Boolean(apiResult.enabled),
      youtubeDataApiError: apiResult.error || null,
      hasHeatmap: htmlSignals.heatmap.length > 0,
      hasTranscript: segments.length > 0,
      hasComments: (apiResult.comments || []).length > 0,
    },
    heatmap: htmlSignals.heatmap,
    chapters,
    comments: apiResult.comments || [],
    transcript: segments,
    captionTracks,
    translationLanguages,
    audioTracks,
    activeAudioTrackId: audioTracks.find((a) => a.isDefault || a.isOriginal)?.language || audioTracks[0]?.language || "",
    transcriptMeta: {
      trackId: activeTrack?.id || null,
      language: activeTrack?.name || null,
      languageCode: activeTrack?.languageCode || null,
      isAutoGenerated: activeTrack?.isAutoGenerated || false,
      segmentCount: segments.length,
    },
  };
}

/**
 * Resolves a single dubbed audio track stream URL via yt-dlp for live preview syncing.
 */
export async function resolveDubAudioStream(videoId, audioLang) {
  if (!videoId || !audioLang) return null;
  const safeLang = audioLang.replace(/[^a-zA-Z0-9_-]/g, "");
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

  const stdout = await runCommandStdout(
    "yt-dlp",
    [
      "--no-warnings",
      "--no-playlist",
      "--js-runtimes",
      `node:${process.execPath}`,
      "-f",
      `ba[language=${safeLang}][ext=m4a]/ba[language=${safeLang}]/ba[ext=m4a]/ba`,
      "-g",
      watchUrl,
    ],
    25000
  );

  const url = stdout
    .split(/\r?\n/)
    .map((u) => u.trim())
    .find((u) => u.startsWith("http"));

  return url || null;
}

/**
 * Downloads only the requested [start, end] clip segment cleanly to local disk via yt-dlp
 * (avoids raw googlevideo HTTP 403 / Error opening input files in FFmpeg).
 */
export function downloadClipSegment({
  videoId,
  start,
  end,
  audioLang = "",
  quality = "1080p",
  ffmpegPath,
  outPath,
  onProgress,
}) {
  return new Promise((resolve, reject) => {
    const maxHeight = quality === "720p" ? 720 : 1080;
    const safeLang = (audioLang || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const formatSelector = safeLang
      ? `bv*[height<=${maxHeight}][ext=mp4]+ba[language=${safeLang}][ext=m4a]/bv*[height<=${maxHeight}][ext=mp4]+ba[language=${safeLang}]/bv*[height<=${maxHeight}][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b`
      : `bv*[height<=${maxHeight}][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b`;

    const s = Math.max(0, Number(start) || 0).toFixed(2);
    const e = Math.max(Number(s) + 1, Number(end) || Number(s) + 10).toFixed(2);
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

    const args = [
      "--no-warnings",
      "--no-playlist",
      "--newline",
      "--js-runtimes",
      `node:${process.execPath}`,
      "--ffmpeg-location",
      ffmpegPath,
      "--download-sections",
      `*${s}-${e}`,
      "-f",
      formatSelector,
      "--merge-output-format",
      "mp4",
      "-o",
      outPath,
      watchUrl,
    ];

    const proc = spawn("yt-dlp", args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stderr = "";
    const handleChunk = (chunk) => {
      const txt = chunk.toString();
      stderr += txt;
      if (stderr.length > 4000) stderr = stderr.slice(-4000);
      const m = txt.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
      if (m) {
        const pct = Math.min(48, Math.max(10, Math.round(Number(m[1]) * 0.4 + 8)));
        onProgress?.(pct);
      }
    };

    proc.stdout?.on("data", handleChunk);
    proc.stderr?.on("data", handleChunk);
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve(outPath);
      else reject(new Error(stderr.slice(-500) || `yt-dlp exited with code ${code}`));
    });
  });
}

/**
 * Resolves downloadable video/audio stream URLs via yt-dlp (respecting selected dub language)
 * or youtubei.js fallback for FFmpeg server-side export.
 */
export async function resolveDownloadableStreams(videoId, audioLang = "", quality = "1080p") {
  const maxHeight = quality === "720p" ? 720 : 1080;
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const safeLang = (audioLang || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const formatSelector = safeLang
      ? `bv*[height<=${maxHeight}][ext=mp4]+ba[language=${safeLang}][ext=m4a]/bv*[height<=${maxHeight}][ext=mp4]+ba[language=${safeLang}]/bv*[height<=${maxHeight}][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b`
      : `bv*[height<=${maxHeight}][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b`;

    const stdout = await runCommandStdout(
      "yt-dlp",
      [
        "--no-warnings",
        "--no-playlist",
        "--js-runtimes",
        `node:${process.execPath}`,
        "-f",
        formatSelector,
        "-g",
        watchUrl,
      ],
      30000
    );
    const urls = stdout
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter((u) => u.startsWith("http"));

    if (urls.length >= 2) {
      return { mode: "dash", videoUrl: urls[0], audioUrl: urls[1], client: "yt-dlp" };
    }
    if (urls.length === 1) {
      return { mode: "muxed", videoUrl: urls[0], audioUrl: null, client: "yt-dlp" };
    }
  } catch {
    // Fallback to youtubei.js
  }

  const yt = await getInnertube();
  const clients = ["ANDROID", "IOS", "TV"];

  for (const client of clients) {
    try {
      const info = await yt.getBasicInfo(videoId, client);
      const formats = info.streaming_data?.formats || [];
      const adaptive = info.streaming_data?.adaptive_formats || [];

      const muxed = formats.find((f) => f.has_video && f.has_audio && f.mime_type?.includes("mp4"));
      if (muxed) {
        const url = muxed.url || (muxed.decipher ? await muxed.decipher(yt.session.player) : null);
        if (url) {
          const probe = await fetch(url, { headers: { Range: "bytes=0-127" } }).catch(() => null);
          if (probe && (probe.status === 200 || probe.status === 206)) {
            return { mode: "muxed", videoUrl: url, audioUrl: null, client };
          }
        }
      }

      const videoCandidates = adaptive
        .filter((f) => f.has_video && !f.has_audio && f.mime_type?.includes("mp4"))
        .sort((a, b) => (b.height || 0) - (a.height || 0));
      const vFmt = videoCandidates.find((f) => (f.height || 720) <= maxHeight) || videoCandidates[0];
      const aFmt =
        adaptive.find(
          (f) =>
            f.has_audio &&
            !f.has_video &&
            f.mime_type?.includes("mp4") &&
            (!audioLang || f.language === audioLang)
        ) || adaptive.find((f) => f.has_audio && !f.has_video);

      if (vFmt && aFmt) {
        const vUrl = vFmt.url || (vFmt.decipher ? await vFmt.decipher(yt.session.player) : null);
        const aUrl = aFmt.url || (aFmt.decipher ? await aFmt.decipher(yt.session.player) : null);
        if (vUrl && aUrl) {
          const probe = await fetch(vUrl, { headers: { Range: "bytes=0-127" } }).catch(() => null);
          if (probe && (probe.status === 200 || probe.status === 206)) {
            return { mode: "dash", videoUrl: vUrl, audioUrl: aUrl, client };
          }
        }
      }
    } catch {
      // Try next client
    }
  }

  return null;
}
