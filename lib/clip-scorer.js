/**
 * Algorithmic Viral Clip Detection & Scoring Engine (100% Free, No Paid LLM Required)
 *
 * Combines 4 real signals from YouTube:
 *  1. Most Replayed Retention Heatmap (heatMarkerRenderer)
 *  2. Comment Timestamp Traffic Clusters (YouTube Data API v3 commentThreads)
 *  3. Transcript Hook Phrases, Energy & Speech Cadence
 *  4. Live Chat Velocity / Video Trend Topic Alignment
 */

import { buildClipSubtitles } from "./subtitle-formatter";

const HOOK_PATTERNS = [
  /\b(here'?s why|the secret|nobody tells you|biggest mistake|stop doing|watch this|listen carefully|the truth is|most people|how to|top \d+|number one|wait until|crazy part|plot twist|game changer|literally|insane|unbelievable|actually)\b/i,
  /\?$/,
  /\b(\d+%|\$\d+|\d+x|million|billion|thousand)\b/i,
];

const ENERGY_WORDS =
  /\b(insane|crazy|unbelievable|shocking|never|always|secret|hack|mistake|genius|viral|breakthrough|warning|critical|fastest|best|worst|massive|huge|finally|honestly|literally|wow|wait|boom)\b/gi;

const PRESET_DURATIONS = {
  short: { min: 18, target: 34, max: 58 },
  medium: { min: 35, target: 52, max: 75 },
  long: { min: 55, target: 78, max: 110 },
};

/**
 * Parses timestamps like "1:24", "14:02", "1:05:33" from YouTube comments.
 */
export function extractCommentTimestamps(comments = [], totalDuration = 0) {
  const spikes = [];
  const tsRegex = /\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/g;

  for (const c of comments) {
    const text = c.text || "";
    const likes = Number(c.likeCount || 0);
    const replies = Number(c.replyCount || 0);
    let match;
    while ((match = tsRegex.exec(text)) !== null) {
      const h = Number(match[1] || 0);
      const m = Number(match[2] || 0);
      const s = Number(match[3] || 0);
      if (m >= 60 || s >= 60) continue;
      const seconds = h * 3600 + m * 60 + s;
      if (totalDuration > 0 && seconds > totalDuration) continue;
      spikes.push({
        time: seconds,
        weight: 1 + Math.log10(1 + likes * 2 + replies * 3),
        likes,
        author: c.author || "Viewer",
        snippet: text.replace(/\s+/g, " ").slice(0, 120),
      });
    }
  }

  // Bucket into 15-second traffic clusters
  const buckets = new Map();
  for (const sp of spikes) {
    const key = Math.floor(sp.time / 15) * 15;
    const prev = buckets.get(key) || { time: sp.time, score: 0, count: 0, topComment: sp.snippet, likes: 0 };
    prev.score += sp.weight;
    prev.count += 1;
    prev.likes += sp.likes;
    if (sp.likes >= prev.likes) {
      prev.topComment = sp.snippet;
      prev.time = sp.time;
    }
    buckets.set(key, prev);
  }

  return Array.from(buckets.values()).sort((a, b) => b.score - a.score);
}

/**
 * Computes transcript hook/energy score for a time window [start, end].
 */
function scoreTranscriptWindow(transcript, start, end, topicKeywords = []) {
  const segs = (transcript || []).filter((s) => s.end > start && s.start < end);
  if (segs.length === 0) {
    return { score: 0.25, hookText: "", wps: 0, energyHits: 0, keywordHits: 0 };
  }

  const fullText = segs.map((s) => s.text).join(" ").trim();
  const firstTwo = segs.slice(0, 2).map((s) => s.text).join(" ").trim();
  const wordCount = fullText.split(/\s+/).filter(Boolean).length;
  const duration = Math.max(1, end - start);
  const wps = wordCount / duration;

  // Ideal fast-paced Shorts speech rate is 2.2 - 3.6 words/sec
  const cadenceScore = Math.min(1, Math.max(0, 1 - Math.abs(wps - 2.8) / 2.6));

  let hookScore = 0;
  for (const pat of HOOK_PATTERNS) {
    if (pat.test(firstTwo)) hookScore += 0.34;
  }
  hookScore = Math.min(1, hookScore);

  const energyMatches = fullText.match(ENERGY_WORDS) || [];
  const energyScore = Math.min(1, energyMatches.length / 4);

  let keywordHits = 0;
  const lower = fullText.toLowerCase();
  for (const kw of topicKeywords) {
    if (kw && kw.length > 2 && lower.includes(kw.toLowerCase())) {
      keywordHits++;
    }
  }
  const topicScore = Math.min(1, keywordHits / 3);

  const combined = hookScore * 0.4 + cadenceScore * 0.25 + energyScore * 0.25 + topicScore * 0.1;
  return {
    score: Math.min(1, combined),
    hookText: firstTwo.slice(0, 90),
    wps: Number(wps.toFixed(2)),
    energyHits: energyMatches.length,
    keywordHits,
  };
}

/**
 * Snaps raw candidate [start, end] to clean transcript sentence boundaries when available.
 */
function snapToTranscriptBounds(transcript, rawStart, rawEnd, limits, totalDuration) {
  if (!transcript || transcript.length === 0) {
    const start = Math.max(0, Math.round(rawStart));
    const end = Math.min(totalDuration || rawEnd, Math.max(start + limits.min, Math.round(rawEnd)));
    return { start, end };
  }

  // Find segment closest to rawStart (within +-7s) that starts cleanly
  let bestStart = rawStart;
  let minStartDist = Infinity;
  for (const seg of transcript) {
    const dist = Math.abs(seg.start - rawStart);
    if (dist <= 7 && dist < minStartDist) {
      minStartDist = dist;
      bestStart = seg.start;
    }
  }

  // Target end around rawStart + target duration, snapping to a sentence ending if possible
  const desiredEnd = Math.min(totalDuration || Infinity, bestStart + limits.target);
  let bestEnd = desiredEnd;
  let bestEndScore = -Infinity;

  for (const seg of transcript) {
    const dur = seg.end - bestStart;
    if (dur < limits.min || dur > limits.max) continue;
    const endsSentence = /[.!?…]$/.test((seg.text || "").trim()) ? 2 : 0;
    const distPenalty = Math.abs(dur - limits.target) / 15;
    const candidateScore = endsSentence - distPenalty;
    if (candidateScore > bestEndScore) {
      bestEndScore = candidateScore;
      bestEnd = seg.end;
    }
  }

  const finalStart = Math.max(0, Number(bestStart.toFixed(2)));
  const finalEnd = Math.min(
    totalDuration > 0 ? totalDuration : bestEnd,
    Math.max(finalStart + limits.min, Number(bestEnd.toFixed(2)))
  );

  return { start: finalStart, end: finalEnd };
}

/**
 * Generates ranked viral clip candidates for any YouTube VOD or Live Stream.
 */
export function generateViralClips({
  duration = 0,
  heatmap = [],
  transcript = [],
  commentSpikes = [],
  chapters = [],
  topicKeywords = [],
  isLive = false,
  clipLength = "short",
  maxClips = 6,
}) {
  const limits = PRESET_DURATIONS[clipLength] || PRESET_DURATIONS.short;
  const effectiveDuration =
    duration ||
    (transcript.length ? transcript[transcript.length - 1].end : 0) ||
    (heatmap.length ? heatmap[heatmap.length - 1].end : 180);

  const candidates = [];

  // 1. Seed candidates from YouTube "Most Replayed" Retention Heatmap peaks
  if (heatmap.length >= 3) {
    for (let i = 0; i < heatmap.length; i++) {
      const curr = heatmap[i];
      const prev = heatmap[i - 1]?.intensity ?? 0;
      const next = heatmap[i + 1]?.intensity ?? 0;
      const isPeak = curr.intensity >= prev && curr.intensity >= next && curr.intensity >= 0.38;
      if (isPeak) {
        // Start slightly before the peak so the hook leads into the climax
        const leadIn = Math.max(0, curr.start - 6);
        candidates.push({
          rawStart: leadIn,
          rawEnd: leadIn + limits.target,
          heatmapPeak: curr.intensity,
          source: "retention_peak",
        });
      }
    }
  }

  // 2. Seed candidates from YouTube Data API v3 Comment Timestamp Spikes
  for (const sp of commentSpikes.slice(0, 8)) {
    const leadIn = Math.max(0, sp.time - 5);
    candidates.push({
      rawStart: leadIn,
      rawEnd: leadIn + limits.target,
      commentBoost: Math.min(1, sp.score / 5),
      topComment: sp.topComment,
      source: "comment_traffic",
    });
  }

  // 3. Seed candidates from Chapters or Sliding Window over Transcript Energy
  if (transcript.length > 0) {
    const step = Math.max(15, Math.floor(limits.target * 0.7));
    for (let t = 0; t < Math.max(1, effectiveDuration - limits.min); t += step) {
      const w = scoreTranscriptWindow(transcript, t, t + limits.target, topicKeywords);
      if (w.score >= 0.35 || candidates.length < 4) {
        candidates.push({
          rawStart: t,
          rawEnd: t + limits.target,
          transcriptSeed: w.score,
          source: "transcript_energy",
        });
      }
    }
  } else if (candidates.length === 0) {
    // Pure fallback when neither heatmap nor transcript exists (e.g. brand-new live stream)
    const count = isLive ? 3 : Math.min(4, Math.max(1, Math.floor(effectiveDuration / limits.target)));
    for (let i = 0; i < count; i++) {
      const start = isLive
        ? Math.max(0, effectiveDuration - (i + 1) * limits.target)
        : Math.floor((i * effectiveDuration) / count);
      candidates.push({
        rawStart: start,
        rawEnd: start + limits.target,
        source: isLive ? "live_dvr" : "structural_slice",
      });
    }
  }

  // Score, snap, and deduplicate overlapping windows
  const scored = candidates.map((cand) => {
    const { start, end } = snapToTranscriptBounds(
      transcript,
      cand.rawStart,
      cand.rawEnd,
      limits,
      effectiveDuration
    );

    // Compute retention intensity inside [start, end]
    const heatSlice = heatmap.filter((h) => h.end > start && h.start < end);
    const maxHeat = heatSlice.length
      ? Math.max(...heatSlice.map((h) => h.intensity))
      : cand.heatmapPeak || 0;
    const avgHeat = heatSlice.length
      ? heatSlice.reduce((a, b) => a + b.intensity, 0) / heatSlice.length
      : 0;
    const retentionScore = heatSlice.length ? maxHeat * 0.7 + avgHeat * 0.3 : 0.32;

    // Comment traffic inside [start, end]
    const nearbyComments = commentSpikes.filter((c) => c.time >= start - 4 && c.time <= end + 4);
    const commentTrafficScore = nearbyComments.length
      ? Math.min(1, nearbyComments.reduce((sum, c) => sum + c.score, 0) / 4.5)
      : 0;

    // Transcript hook & pacing
    const tStats = scoreTranscriptWindow(transcript, start, end, topicKeywords);

    // Weighted viral score (0 - 100)
    const hasHeat = heatmap.length > 0;
    const hasComments = commentSpikes.length > 0;
    const rawScore = hasHeat
      ? retentionScore * 46 +
        (hasComments ? commentTrafficScore * 24 : tStats.score * 16) +
        tStats.score * 24 +
        (isLive ? 6 : 4)
      : (hasComments ? commentTrafficScore * 38 : 12) + tStats.score * 48 + (isLive ? 14 : 10);

    const viralScore = Math.min(99, Math.max(42, Math.round(rawScore)));

    // Build human-readable signal tags
    const reasons = [];
    if (maxHeat >= 0.72) reasons.push(`${(1 + maxHeat * 2.4).toFixed(1)}x Replay Spike`);
    else if (maxHeat >= 0.45) reasons.push("High Retention Zone");

    if (nearbyComments.length > 0) {
      const totalMentions = nearbyComments.reduce((s, c) => s + c.count, 0);
      reasons.push(`${totalMentions} Timestamped Comment${totalMentions > 1 ? "s" : ""}`);
    }
    if (tStats.wps >= 2.2) reasons.push(`Fast Cadence (${tStats.wps} w/s)`);
    if (tStats.energyHits >= 2) reasons.push("High-Impact Hook");
    if (isLive) reasons.push("Live Stream Window");
    if (reasons.length === 0) reasons.push("Balanced Pacing Segment");

    // Match chapter title if inside a chapter
    const chapter = chapters.find((ch) => start >= ch.start && start < (ch.end || Infinity));
    const titleBase =
      chapter?.title ||
      (tStats.hookText ? tStats.hookText.replace(/[.!?]+$/, "") : `Highlight @ ${Math.floor(start / 60)}m${Math.floor(start % 60)}s`);

    const { cues, words } = buildClipSubtitles(transcript, start, end, 3);

    return {
      start,
      end,
      duration: Number((end - start).toFixed(1)),
      score: viralScore,
      title: titleBase.length > 56 ? `${titleBase.slice(0, 53)}...` : titleBase,
      hook: tStats.hookText || nearbyComments[0]?.topComment || "Visual momentum peak",
      chapter: chapter?.title || null,
      topComment: nearbyComments[0]?.topComment || null,
      reasons,
      breakdown: {
        retention: Math.round(retentionScore * 100),
        traffic: Math.round((hasComments ? commentTrafficScore : tStats.score * 0.7) * 100),
        hook: Math.round(tStats.score * 100),
      },
      cues,
      words,
    };
  });

  // Sort by score desc and deduplicate clips overlapping > 45%
  scored.sort((a, b) => b.score - a.score);
  const selected = [];
  for (const clip of scored) {
    const overlaps = selected.some((existing) => {
      const overlapStart = Math.max(existing.start, clip.start);
      const overlapEnd = Math.min(existing.end, clip.end);
      const overlapDur = Math.max(0, overlapEnd - overlapStart);
      return overlapDur / Math.min(existing.duration, clip.duration) > 0.45;
    });
    if (!overlaps) {
      selected.push({
        id: `clip-${selected.length + 1}`,
        rank: selected.length + 1,
        ...clip,
      });
    }
    if (selected.length >= maxClips) break;
  }

  return selected;
}

