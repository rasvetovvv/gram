"use client";

import type { StoryEditor } from "@/lib/types";
import { StoryMedia } from "./story-media";

function color(value: string | undefined, fallback: string) {
  if (!value || !/^#[\da-f]{6}([\da-f]{2})?$/i.test(value)) return fallback;
  // Eight-digit colors use Android's AARRGGBB in the shared native document.
  return value.length === 9 ? `#${value.slice(3)}${value.slice(1, 3)}` : value;
}

function number(value: number | undefined, fallback: number, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** The same normalized composition coordinates are used by Preview and the web. */
export function StoryCanvas({ editor, ...media }: {
  editor?: StoryEditor | null;
  url: string;
  alt: string;
  thumbnail?: boolean;
  muted?: boolean;
  onEnded?: () => void;
  onDuration?: (seconds: number) => void;
}) {
  if (!editor) return <StoryMedia key={media.url} {...media} />;
  const background = color(editor.backgroundColor, "#202028");
  const rgb = [1, 3, 5].map((at) => parseInt(background.slice(at, at + 2), 16));
  const foreground = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 160 ? "#111116" : "#ffffff";
  const layers = [...(editor.layers ?? [])].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  return (
    <div className="relative h-full w-full overflow-hidden" style={{ backgroundColor: background, containerType: "inline-size", zIndex: editor.type === "TEXT" && !media.thumbnail ? 1 : undefined, pointerEvents: "none" }}>
      {editor.type !== "TEXT" ? <StoryMedia key={media.url} {...media} kind={editor.type} /> : null}
      {editor.text ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-[8%]">
          <p className="m-0 max-h-[90%] max-w-full whitespace-pre-wrap break-words text-center font-bold leading-[1.25]"
            style={{ color: foreground, fontSize: editor.text.length > 300 ? "clamp(14px, 4.5cqw, 24px)" : "clamp(12px, 6cqw, 30px)", textShadow: editor.type === "TEXT" ? undefined : "0 2px 6px rgba(0,0,0,.7)", overflowY: media.thumbnail ? "hidden" : "auto", pointerEvents: editor.type === "TEXT" && !media.thumbnail ? "auto" : "none" }}>
            {editor.text}
          </p>
        </div>
      ) : null}
      {layers.map((layer, index) => (
        <div key={layer.id} className="pointer-events-none absolute max-w-[90%] whitespace-pre-wrap break-words font-bold leading-[1.2]"
          style={{ left: `${number(layer.x, .5, -2, 3) * 100}%`, top: `${number(layer.y, .5, -2, 3) * 100}%`, zIndex: index + 1,
            transform: `translate(-50%, -50%) rotate(${number(layer.rotation, 0, -3600, 3600)}deg) scale(${number(layer.scale, 1, .05, 10)})`,
            fontSize: layer.type === "sticker" ? "12cqw" : "6cqw", color: layer.type === "text" ? color(layer.color, "#ffffff") : undefined,
            textAlign: layer.type === "text" ? layer.align ?? "center" : "center" }}>
          {layer.type === "text" ? layer.text : layer.value}
        </div>
      ))}
    </div>
  );
}
