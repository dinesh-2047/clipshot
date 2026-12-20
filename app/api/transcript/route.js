import { NextResponse } from "next/server";
import { fetchTranscriptFromUrl } from "@/lib/youtube-engine";

export async function POST(request) {
  try {
    const { baseUrl, translateTo = "" } = await request.json();
    if (!baseUrl || !baseUrl.startsWith("https://www.youtube.com/api/timedtext")) {
      return NextResponse.json({ error: "Invalid caption track URL." }, { status: 400 });
    }

    const { segments } = await fetchTranscriptFromUrl(baseUrl, translateTo);
    if (!segments.length) {
      return NextResponse.json(
        {
          error: translateTo
            ? "YouTube rate-limited auto-translation for this language. Try one of the creator's uploaded subtitle tracks."
            : "No captions returned for this track.",
        },
        { status: 422 }
      );
    }

    return NextResponse.json({ success: true, segments });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to switch subtitle track." },
      { status: 500 }
    );
  }
}

