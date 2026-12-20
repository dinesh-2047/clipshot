"use client";

import { SUBTITLE_PRESETS } from "@/lib/subtitle-formatter";
import { formatTimecode } from "@/lib/youtube-url";
import { Type, SlidersHorizontal, Captions, Globe, Loader2 } from "lucide-react";

const HIGHLIGHT_SWATCHES = ["#C8FF00", "#FF4522", "#FFD60A", "#38BDF8", "#FFFFFF"];

export default function SubtitleEditorPanel({
  subtitleStyle,
  onChangeStyle,
  cues = [],
  onUpdateCueText,
  captionTracks = [],
  translationLanguages = [],
  selectedCaptionValue = "",
  onSelectCaptionLanguage,
  captionLoading = false,
  captionError = "",
}) {
  const activePreset = SUBTITLE_PRESETS[subtitleStyle.presetId] || SUBTITLE_PRESETS.kinetic;

  const selectPreset = (preset) => {
    onChangeStyle({
      ...subtitleStyle,
      presetId: preset.id,
      highlightColor: preset.highlightColor,
      primaryColor: preset.primaryColor,
      fontSize: preset.fontSize,
      uppercase: preset.uppercase,
    });
  };

  return (
    <div className="studio-panel rounded-2xl p-4 space-y-5">
      {/* Subtitle Language Switcher */}
      {captionTracks.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-zinc-300">
              <Globe className="h-3.5 w-3.5 text-[#C8FF00]" />
              Subtitle Language
            </span>
            {captionLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C8FF00]" />}
          </div>

          <select
            value={selectedCaptionValue}
            disabled={captionLoading}
            onChange={(e) => onSelectCaptionLanguage?.(e.target.value)}
            aria-label="Select subtitle language"
            className="w-full rounded-xl bg-[#07080A] border border-white/12 px-3 py-2 text-xs font-mono text-white focus:border-[#C8FF00] focus:outline-none cursor-pointer"
          >
            <optgroup label="Creator & YouTube Captions" className="bg-[#0E1015]">
              {captionTracks.map((track) => (
                <option key={track.id} value={`track:${track.id}`} className="bg-[#0E1015]">
                  {track.name} ({track.languageCode})
                </option>
              ))}
            </optgroup>

            {translationLanguages.length > 0 && (
              <optgroup label="Auto-Translate" className="bg-[#0E1015]">
                {translationLanguages.map((tl) => (
                  <option
                    key={tl.languageCode}
                    value={`tlang:${tl.languageCode}`}
                    className="bg-[#0E1015]"
                  >
                    Translate → {tl.name} ({tl.languageCode})
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          {captionError && <p className="text-[11px] text-amber-300">{captionError}</p>}
        </div>
      )}

      {/* Preset Picker */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-zinc-300">
            <Type className="h-3.5 w-3.5 text-[#C8FF00]" />
            Caption Style
          </span>
          <span className="text-[11px] font-mono text-zinc-500">ASS + LIVE SYNC</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {Object.values(SUBTITLE_PRESETS).map((preset) => {
            const active = activePreset.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => selectPreset(preset)}
                className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  active
                    ? "border-[#C8FF00]/60 bg-[#C8FF00]/10"
                    : "border-white/8 bg-[#07080A]/70 hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">{preset.name}</span>
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: preset.highlightColor }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-zinc-400 line-clamp-1">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Controls: Position, Size, Uppercase, Highlight Color */}
      <div className="space-y-3 rounded-xl bg-[#07080A]/80 border border-white/8 p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
          <SlidersHorizontal className="h-3 w-3" />
          Kinetic Controls
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>Vertical Pos</span>
              <span className="font-mono text-zinc-200">{subtitleStyle.yPercent}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={88}
              value={subtitleStyle.yPercent}
              onChange={(e) =>
                onChangeStyle({ ...subtitleStyle, yPercent: Number(e.target.value) })
              }
              className="w-full accent-[#C8FF00]"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>Font Scale</span>
              <span className="font-mono text-zinc-200">{subtitleStyle.fontSize}px</span>
            </div>
            <input
              type="range"
              min={36}
              max={80}
              value={subtitleStyle.fontSize}
              onChange={(e) =>
                onChangeStyle({ ...subtitleStyle, fontSize: Number(e.target.value) })
              }
              className="w-full accent-[#C8FF00]"
            />
          </label>
        </div>

        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-400 mr-1">Highlight:</span>
            {HIGHLIGHT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onChangeStyle({ ...subtitleStyle, highlightColor: hex })}
                style={{ backgroundColor: hex }}
                className={`h-5 w-5 rounded-full border transition cursor-pointer ${
                  subtitleStyle.highlightColor === hex
                    ? "border-white scale-110 ring-2 ring-white/30"
                    : "border-white/20 opacity-80 hover:opacity-100"
                }`}
                aria-label={`Select highlight color ${hex}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              onChangeStyle({ ...subtitleStyle, uppercase: !subtitleStyle.uppercase })
            }
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono transition cursor-pointer ${
              subtitleStyle.uppercase
                ? "border-[#C8FF00]/45 bg-[#C8FF00]/12 text-[#C8FF00]"
                : "border-white/10 bg-white/5 text-zinc-400"
            }`}
          >
            AA {subtitleStyle.uppercase ? "CAPS" : "Mixed"}
          </button>
        </div>
      </div>

      {/* Inline Caption Cue Editor */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-zinc-300">
            <Captions className="h-3.5 w-3.5 text-[#FF4522]" />
            Edit Clip Subtitles ({cues.length})
          </span>
          <span className="text-[11px] text-zinc-500">Click text to polish</span>
        </div>

        {cues.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/12 p-4 text-center text-xs text-zinc-400">
            No YouTube captions found in this segment. Switch subtitle language or adjust In/Out handles.
          </div>
        ) : (
          <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
            {cues.map((cue, idx) => (
              <div
                key={cue.id}
                className="flex items-center gap-2 rounded-lg bg-[#07080A] border border-white/8 px-2.5 py-1.5 focus-within:border-[#C8FF00]/50 transition"
              >
                <span className="font-mono text-[10px] text-zinc-500 shrink-0 w-11">
                  {formatTimecode(cue.start)}
                </span>
                <input
                  type="text"
                  value={cue.text}
                  onChange={(e) => onUpdateCueText?.(idx, e.target.value)}
                  className="w-full bg-transparent text-xs text-zinc-200 focus:outline-none"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
