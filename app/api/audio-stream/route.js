import { NextResponse } from "next/server";
import { resolveDubAudioStream } from "@/lib/youtube-engine";

// Simple short-lived cache for resolved audio stream URLs (expires in 15 min)
const audioCache = new Map();

export async function GET(request) {
  try {
    const videoId = request.nextUrl.searchParams.get("videoId");
    const lang = request.nextUrl.searchParams.get("lang");
    if (!videoId || !lang) {
      return NextResponse.json({ error: "Missing videoId or lang" }, { status: 400 });
    }

    const cacheKey = `${videoId}:${lang}`;
    const cached = audioCache.get(cacheKey);
    let streamUrl = cached && cached.expires > Date.now() ? cached.url : null;

    if (!streamUrl) {
      streamUrl = await resolveDubAudioStream(videoId, lang);
      if (!streamUrl) {
        return NextResponse.json({ error: "Dubbed audio track unavailable" }, { status: 404 });
      }
      audioCache.set(cacheKey, { url: streamUrl, expires: Date.now() + 15 * 60 * 1000 });
    }

    const range = request.headers.get("range");
    const upstreamHeaders = {};
    if (range) upstreamHeaders.Range = range;

    const upstream = await fetch(streamUrl, { headers: upstreamHeaders });
    if (!upstream.ok && upstream.status !== 206) {
      audioCache.delete(cacheKey);
      return NextResponse.json({ error: "Audio stream fetch failed" }, { status: 502 });
    }

    const headers = new Headers();
    headers.set("Content-Type", upstream.headers.get("content-type") || "audio/mp4");
    headers.set("Accept-Ranges", "bytes");
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);
    headers.set("Cache-Control", "no-store");

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to stream dubbed audio." },
      { status: 500 }
    );
  }
}

