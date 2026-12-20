import { NextResponse } from "next/server";
import { parseYouTubeInput } from "@/lib/youtube-url";
import { analyzeYouTubeVideo, resolveLiveChannelUrl } from "@/lib/youtube-engine";
import { extractCommentTimestamps, generateViralClips } from "@/lib/clip-scorer";

export async function POST(request) {
  try {
    const body = await request.json();
    const { url, apiKey = "", clipLength = "short", maxClips = 6 } = body || {};

    const parsed = parseYouTubeInput(url);
    if (!parsed.valid) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    let videoId = parsed.videoId;
    if (parsed.needsLiveResolve) {
      videoId = await resolveLiveChannelUrl(parsed.normalizedUrl);
    }

    const analysis = await analyzeYouTubeVideo(videoId, apiKey);
    const commentSpikes = extractCommentTimestamps(analysis.comments, analysis.video.duration);

    const clips = generateViralClips({
      duration: analysis.video.duration,
      heatmap: analysis.heatmap,
      transcript: analysis.transcript,
      commentSpikes,
      chapters: analysis.chapters,
      topicKeywords: analysis.video.tags || [],
      isLive: analysis.isLive,
      clipLength,
      maxClips: Math.min(10, Math.max(1, Number(maxClips) || 6)),
    });

    return NextResponse.json({
      success: true,
      video: analysis.video,
      isLive: analysis.isLive,
      liveDetails: analysis.liveDetails,
      apiStatus: analysis.apiStatus,
      heatmap: analysis.heatmap,
      commentSpikes,
      chapters: analysis.chapters,
      transcript: analysis.transcript,
      captionTracks: analysis.captionTracks,
      translationLanguages: analysis.translationLanguages,
      audioTracks: analysis.audioTracks,
      activeAudioTrackId: analysis.activeAudioTrackId,
      transcriptMeta: analysis.transcriptMeta,
      clips,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to analyze YouTube link." },
      { status: 500 }
    );
  }
}
