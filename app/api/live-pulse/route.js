import { NextResponse } from "next/server";

const HYPE_PATTERN = /\b(clip|omg|wtf|insane|clutch|gg|lets go|let's go|w+|l+|haha|lol|lmao|bruh|no way|crazy|goat)\b|!{2,}|🔥|💀|😂|🤯/i;

export async function GET(request) {
  const { searchParams } = request.nextUrl;
  const videoId = searchParams.get("videoId");
  const liveChatId = searchParams.get("liveChatId");
  const pageToken = searchParams.get("pageToken") || "";
  const apiKey = (request.headers.get("x-youtube-api-key") || process.env.YOUTUBE_API_KEY || "").trim();

  if (!videoId) {
    return NextResponse.json({ error: "Missing videoId" }, { status: 400 });
  }

  if (!apiKey) {
    return NextResponse.json({
      liveApiActive: false,
      concurrentViewers: null,
      messages: [],
      velocityPerMin: 0,
      hypeRatio: 0,
      spikeDetected: false,
      note: "Monitoring live YouTube stream DVR window.",
    });
  }

  try {
    // 1. Poll live concurrent viewers
    const vRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails&id=${encodeURIComponent(
        videoId
      )}&key=${encodeURIComponent(apiKey)}`
    );
    const vJson = await vRes.json();
    const liveDetails = vJson.items?.[0]?.liveStreamingDetails || {};
    const activeChatId = liveChatId || liveDetails.activeLiveChatId;

    let messages = [];
    let nextPageToken = null;
    let pollingIntervalMillis = 5000;
    let velocityPerMin = 0;
    let hypeRatio = 0;

    // 2. Poll YouTube Data API v3 liveChat/messages if chat is active
    if (activeChatId) {
      const chatUrl = new URL("https://www.googleapis.com/youtube/v3/liveChat/messages");
      chatUrl.searchParams.set("liveChatId", activeChatId);
      chatUrl.searchParams.set("part", "snippet,authorDetails");
      chatUrl.searchParams.set("maxResults", "60");
      chatUrl.searchParams.set("key", apiKey);
      if (pageToken) chatUrl.searchParams.set("pageToken", pageToken);

      const cRes = await fetch(chatUrl.toString());
      if (cRes.ok) {
        const cJson = await cRes.json();
        nextPageToken = cJson.nextPageToken || null;
        pollingIntervalMillis = Math.max(3000, cJson.pollingIntervalMillis || 5000);

        const items = cJson.items || [];
        messages = items.map((m) => {
          const text = m.snippet?.displayMessage || "";
          return {
            id: m.id,
            author: m.authorDetails?.displayName || "Viewer",
            text,
            publishedAt: m.snippet?.publishedAt,
            isHype: HYPE_PATTERN.test(text) || (text.length >= 4 && text === text.toUpperCase()),
          };
        });

        if (messages.length >= 2) {
          const firstTs = new Date(messages[0].publishedAt).getTime();
          const lastTs = new Date(messages[messages.length - 1].publishedAt).getTime();
          const spanMin = Math.max(0.15, (lastTs - firstTs) / 60000);
          velocityPerMin = Math.round(messages.length / spanMin);
        } else {
          velocityPerMin = messages.length * 10;
        }

        const hypeCount = messages.filter((m) => m.isHype).length;
        hypeRatio = messages.length > 0 ? Math.round((hypeCount / messages.length) * 100) : 0;
      }
    }

    return NextResponse.json({
      liveApiActive: true,
      activeLiveChatId: activeChatId || null,
      concurrentViewers: liveDetails.concurrentViewers ? Number(liveDetails.concurrentViewers) : null,
      nextPageToken,
      pollingIntervalMillis,
      velocityPerMin,
      hypeRatio,
      spikeDetected: velocityPerMin >= 45 || hypeRatio >= 35,
      messages: messages.slice(-14),
    });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Failed to poll live stream" }, { status: 500 });
  }
}

