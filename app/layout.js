import { Plus_Jakarta_Sans, JetBrains_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-serif-editorial",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata = {
  title: "ClipShot - Free YouTube & Live Viral Clip Studio",
  description:
    "Turn any YouTube video or live stream into edited, subtitled viral clips using Most Replayed heatmaps, YouTube Data API v3 traffic spikes, and local FFmpeg rendering — 100% free.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${jetbrains.variable} ${instrumentSerif.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#07080A] text-[#F5F6F8] selection:bg-[#C8FF00] selection:text-[#07080A]">
        {children}
      </body>
    </html>
  );
}
