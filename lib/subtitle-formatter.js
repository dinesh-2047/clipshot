/**
 * Free Subtitle & Kinetic Caption Engine
 * Builds word-level timed captions, SRT, VTT, and styled ASS files for burned-in MP4 exports.
 */

export const SUBTITLE_PRESETS = {
  kinetic: {
    id: "kinetic",
    name: "Kinetic Punch",
    description: "Bold uppercase pop with active word highlight",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 64,
    primaryColor: "#FFFFFF",
    highlightColor: "#C8FF00",
    outlineColor: "#08090B",
    uppercase: true,
    wordsPerCue: 3,
  },
  broadcast: {
    id: "broadcast",
    name: "Broadcast Lower",
    description: "Crisp studio pill with signal red emphasis",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 48,
    primaryColor: "#F5F6F8",
    highlightColor: "#FF4522",
    outlineColor: "#09090B",
    uppercase: false,
    wordsPerCue: 5,
  },
  editorial: {
    id: "editorial",
    name: "Editorial Serif",
    description: "High-contrast cinema italic subtitles",
    fontFamily: "Instrument Serif",
    fontSize: 56,
    primaryColor: "#FBF9F5",
    highlightColor: "#FFD60A",
    outlineColor: "#0A0A0C",
    uppercase: false,
    wordsPerCue: 5,
  },
  terminal: {
    id: "terminal",
    name: "Mono Telemetry",
    description: "Technical monospace captions for dev & finance clips",
    fontFamily: "JetBrains Mono",
    fontSize: 42,
    primaryColor: "#E5E7EB",
    highlightColor: "#38BDF8",
    outlineColor: "#05070A",
    uppercase: true,
    wordsPerCue: 4,
  },
};

/**
 * Slices full transcript segments into clip-relative cues and strictly monotonic word-level timestamps.
 */
export function buildClipSubtitles(transcriptSegments, clipStart, clipEnd, wordsPerCue = 4) {
  const inRange = (transcriptSegments || []).filter(
    (seg) => seg.end > clipStart && seg.start < clipEnd && seg.text?.trim()
  );

  const words = [];
  for (const seg of inRange) {
    const segStart = Math.max(clipStart, seg.start) - clipStart;
    const segEnd = Math.min(clipEnd, seg.end) - clipStart;
    const segDur = Math.max(0.15, segEnd - segStart);

    if (Array.isArray(seg.words) && seg.words.length > 0) {
      for (const w of seg.words) {
        if (w.end > clipStart && w.start < clipEnd && w.text?.trim()) {
          const ws = Math.max(0, w.start - clipStart);
          const we = Math.max(ws + 0.05, Math.min(clipEnd, w.end) - clipStart);
          words.push({
            text: w.text.trim(),
            start: Number(ws.toFixed(3)),
            end: Number(we.toFixed(3)),
          });
        }
      }
      continue;
    }

    const tokens = seg.text.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;

    const weights = tokens.map((t) => Math.max(2, t.length));
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    let cursor = segStart;
    for (let i = 0; i < tokens.length; i++) {
      const share = (weights[i] / totalWeight) * segDur;
      const wStart = cursor;
      const wEnd = i === tokens.length - 1 ? segEnd : Math.min(segEnd, cursor + share);
      words.push({
        text: tokens[i],
        start: Number(wStart.toFixed(3)),
        end: Number(Math.max(wStart + 0.06, wEnd).toFixed(3)),
      });
      cursor = wEnd;
    }
  }

  // Ensure strictly chronological, non-overlapping words
  words.sort((a, b) => a.start - b.start);
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i].end > words[i + 1].start) {
      words[i].end = Number(Math.max(words[i].start + 0.04, words[i + 1].start).toFixed(3));
    }
  }

  // Group words into compact visual cues, breaking naturally on pauses or sentence endings
  const cues = [];
  const maxPerCue = Math.max(1, wordsPerCue);
  let bucket = [];

  const flushBucket = () => {
    if (bucket.length === 0) return;
    cues.push({
      id: `cue-${cues.length}-${bucket[0].start}`,
      start: bucket[0].start,
      end: bucket[bucket.length - 1].end,
      text: bucket.map((w) => w.text).join(" "),
      words: bucket,
    });
    bucket = [];
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = bucket[bucket.length - 1];
    const pauseGap = prev ? w.start - prev.end : 0;

    if (bucket.length >= maxPerCue || (bucket.length >= 2 && pauseGap > 0.65)) {
      flushBucket();
    }

    bucket.push(w);

    if (/[.!?।]$/.test(w.text) && bucket.length >= 2) {
      flushBucket();
    }
  }
  flushBucket();

  return { words, cues };
}

function formatSrtTime(seconds) {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe % 1) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(
    2,
    "0"
  )},${String(Math.min(999, ms)).padStart(3, "0")}`;
}

function formatVttTime(seconds) {
  return formatSrtTime(seconds).replace(",", ".");
}

function formatAssTime(seconds) {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.min(99, Math.floor((safe % 1) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(
    2,
    "0"
  )}`;
}

function hexToAssBgr(hex) {
  const clean = (hex || "#FFFFFF").replace("#", "");
  if (clean.length !== 6) return "&H00FFFFFF";
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H00${b}${g}${r}`.toUpperCase();
}

export function generateSRT(cues, uppercase = false) {
  return (cues || [])
    .map((cue, idx) => {
      const text = uppercase ? cue.text.toUpperCase() : cue.text;
      return `${idx + 1}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}\n${text}\n`;
    })
    .join("\n");
}

export function generateVTT(cues, uppercase = false) {
  const body = (cues || [])
    .map((cue) => {
      const text = uppercase ? cue.text.toUpperCase() : cue.text;
      return `${formatVttTime(cue.start)} --> ${formatVttTime(cue.end)}\n${text}\n`;
    })
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

/**
 * Generates an Advanced SubStation Alpha (.ass) subtitle file with karaoke/active-word
 * highlighting and proper aspect-ratio play resolution for FFmpeg burn-in.
 */
export function generateASS(cues, options = {}) {
  const {
    presetId = "kinetic",
    aspect = "9:16",
    quality = "1080p",
    yPercent = 76,
    uppercase = true,
    primaryColor = "#FFFFFF",
    highlightColor = "#C8FF00",
    fontSize = 62,
  } = options;

  const is1080 = quality !== "720p";
  const isVertical = aspect === "9:16";
  const isSquare = aspect === "1:1";
  const playResX = is1080
    ? isVertical || isSquare
      ? 1080
      : 1920
    : isVertical || isSquare
    ? 720
    : 1280;
  const playResY = is1080 ? (isVertical ? 1920 : 1080) : isVertical ? 1280 : 720;

  const marginV = Math.max(28, Math.round(((100 - yPercent) / 100) * playResY));
  const scaleFactor = is1080 ? (isVertical ? 1 : 0.85) : isVertical ? 0.67 : 0.58;
  const scaledFontSize = Math.round((fontSize || 62) * scaleFactor);
  const primaryAss = hexToAssBgr(primaryColor);
  const secondaryAss = hexToAssBgr(highlightColor);
  const fontName = presetId === "terminal" ? "Consolas" : presetId === "editorial" ? "Georgia" : "Arial";

  const header = `[Script Info]
Title: ClipShot Burned Captions
ScriptType: v4.00+
PlayResX: ${playResX}
PlayResY: ${playResY}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${scaledFontSize},${primaryAss},${secondaryAss},&H0008090B,&H80000000,-1,${
    presetId === "editorial" ? -1 : 0
  },0,0,100,100,1,0,1,5,2,2,64,64,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events = (cues || []).map((cue) => {
    const start = formatAssTime(cue.start);
    const end = formatAssTime(cue.end);
    // Use ASS karaoke tags \kf for smooth active-word sweep highlight
    const wordTags = (cue.words || [])
      .map((w) => {
        const cs = Math.max(6, Math.round((w.end - w.start) * 100));
        const label = (uppercase ? w.text.toUpperCase() : w.text).replace(/[{}]/g, "");
        return `{\\k${cs}}${label}`;
      })
      .join(" ");
    const fallbackText = (uppercase ? cue.text.toUpperCase() : cue.text).replace(/[{}]/g, "");
    const lineText = wordTags || fallbackText;
    return `Dialogue: 0,${start},${end},Default,,0,0,0,,${lineText}`;
  });

  return header + events.join("\n") + "\n";
}

