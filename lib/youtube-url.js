/**
 * Parses any YouTube URL (VOD, Shorts, Live, Embed, @handle/live, or raw 11-char ID)
 * into a structured descriptor.
 */

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function parseYouTubeInput(rawInput) {
  if (!rawInput || typeof rawInput !== "string") {
    return { valid: false, error: "Please enter a YouTube video or live link." };
  }

  const trimmed = rawInput.trim();

  // Direct 11-character video ID
  if (VIDEO_ID_RE.test(trimmed)) {
    return {
      valid: true,
      videoId: trimmed,
      sourceHint: "vod",
      needsLiveResolve: false,
      normalizedUrl: `https://www.youtube.com/watch?v=${trimmed}`,
    };
  }

  let parsed;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return { valid: false, error: "Invalid URL format. Paste a valid YouTube link." };
  }

  const hostname = parsed.hostname.replace(/^www\./, "").toLowerCase();
  const isYouTubeDomain =
    hostname === "youtube.com" ||
    hostname === "m.youtube.com" ||
    hostname === "music.youtube.com" ||
    hostname === "youtu.be" ||
    hostname === "youtube-nocookie.com";

  if (!isYouTubeDomain) {
    return { valid: false, error: "URL must be a youtube.com or youtu.be link." };
  }

  const parts = parsed.pathname.split("/").filter(Boolean);
  let videoId = null;
  let sourceHint = "vod";

  if (hostname === "youtu.be" && parts[0]) {
    videoId = parts[0];
  } else if (parsed.searchParams.get("v")) {
    videoId = parsed.searchParams.get("v");
  } else if (parts[0] === "live" && parts[1]) {
    videoId = parts[1];
    sourceHint = "live";
  } else if (parts[0] === "shorts" && parts[1]) {
    videoId = parts[1];
    sourceHint = "shorts";
  } else if ((parts[0] === "embed" || parts[0] === "v") && parts[1]) {
    videoId = parts[1];
  } else if (
    (parts[0]?.startsWith("@") || parts[0] === "channel" || parts[0] === "c") &&
    parts[parts.length - 1] === "live"
  ) {
    // Channel live URL like youtube.com/@NASA/live — needs server resolution
    return {
      valid: true,
      videoId: null,
      sourceHint: "live",
      needsLiveResolve: true,
      normalizedUrl: parsed.toString(),
    };
  }

  if (!videoId || !VIDEO_ID_RE.test(videoId)) {
    return {
      valid: false,
      error: "Could not find a valid 11-character YouTube video ID in that link.",
    };
  }

  return {
    valid: true,
    videoId,
    sourceHint,
    needsLiveResolve: false,
    startOffset: parseTimeParam(parsed.searchParams.get("t")),
    normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

function parseTimeParam(t) {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t);
  const match = t.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

export function formatTimecode(seconds, includeMs = false) {
  const safe = Math.max(0, Number(seconds) || 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe % 1) * 100);
  const base =
    hrs > 0
      ? `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
      : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return includeMs ? `${base}.${String(ms).padStart(2, "0")}` : base;
}

export function parseIsoDuration(iso) {
  if (!iso || typeof iso !== "string") return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
}

