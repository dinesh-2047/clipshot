import { NextResponse } from "next/server";
import { parseIsoDuration } from "@/lib/youtube-url";

const CURATED_PRESETS = [
  {
    id: "M7lc1UVf-VE",
    title: "YouTube Developers Live: Embedded Player & IFrame API Deep Dive",
    channelTitle: "Google for Developers",
    url: "https://www.youtube.com/watch?v=M7lc1UVf-VE",
    tag: "API + Captions",
    thumbnail: "https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg",
  },
  {
    id: "jNQXAC9IVRw",
    title: "Me at the zoo (Classic Most Replayed Heatmap Test)",
    channelTitle: "jawed",
    url: "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    tag: "Heatmap Demo",
    thumbnail: "https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg",
  },
  {
    id: "aqz-KE-bpKQ",
    title: "Big Buck Bunny 60fps 4K — Open Cinema Clip & Reframe Test",
    channelTitle: "Blender Foundation",
    url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
    tag: "4K Reframe",
    thumbnail: "https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg",
  },
];

export async function GET(request) {
  const apiKey = (request.headers.get("x-youtube-api-key") || process.env.YOUTUBE_API_KEY || "").trim();
  const regionCode = request.nextUrl.searchParams.get("region") || "US";

  if (!apiKey) {
    return NextResponse.json({
      source: "curated",
      items: CURATED_PRESETS,
    });
  }

  try {
    const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&chart=mostPopular&regionCode=${encodeURIComponent(
      regionCode
    )}&maxResults=8&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url);
    const json = await res.json();
    if (!res.ok || json.error) {
      return NextResponse.json({
        source: "curated",
        items: CURATED_PRESETS,
        warning: json.error?.message,
      });
    }

    const items = (json.items || []).map((v) => ({
      id: v.id,
      title: v.snippet?.title,
      channelTitle: v.snippet?.channelTitle,
      url: `https://www.youtube.com/watch?v=${v.id}`,
      duration: parseIsoDuration(v.contentDetails?.duration),
      viewCount: Number(v.statistics?.viewCount || 0),
      tag: "Trending #US",
      thumbnail: v.snippet?.thumbnails?.high?.url || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
    }));

    return NextResponse.json({
      source: "youtube_trending_api",
      items: items.length ? items : CURATED_PRESETS,
    });
  } catch {
    return NextResponse.json({
      source: "curated",
      items: CURATED_PRESETS,
    });
  }
}

