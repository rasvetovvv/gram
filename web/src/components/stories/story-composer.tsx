"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, ImagePlus, Loader2, Pin, X } from "@/components/icons";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { useToast } from "../ui/toast";
import { StoryCanvas } from "./story-canvas";

/** A story's window, the length the whole reference uses. */
const DAY_MS = 24 * 60 * 60 * 1000;
/** The server's own limit on a caption; the field says so rather than failing on submit. */
const CAPTION_MAX = 120;

/**
 * Publishing a story: pick a picture or a clip, write a line over it if there is one to write,
 * and decide whether it stays on the profile after its day is up.
 *
 * The file is uploaded the moment it is chosen, so what the author previews is the same bytes
 * the story will carry — and a rejected file is refused here rather than at publish.
 */
export function StoryComposer({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const [media, setMedia] = useState<{ url: string; preview: string; kind: "IMAGE" | "VIDEO" } | null>(null);
  const [caption, setCaption] = useState("");
  const [keep, setKeep] = useState(false);
  const [mode, setMode] = useState<"media" | "text">("media");
  const [textStory, setTextStory] = useState("");
  const [background, setBackground] = useState("#284158");
  const [visibility, setVisibility] = useState<"PUBLIC" | "FOLLOWERS">("PUBLIC");

  function reset() {
    generation.current++;
    if (media) URL.revokeObjectURL(media.preview);
    setMedia(null);
    setCaption("");
    setKeep(false);
    setMode("media");
    setTextStory("");
    setBackground("#284158");
    setVisibility("PUBLIC");
  }

  const upload = useMutation({
    mutationFn: async ({ file }: { file: File; revision: number }) => {
      const stored = await api.uploadStoryMedia(file);
      return { url: stored.url, preview: URL.createObjectURL(file), kind: file.type.startsWith("video/") ? "VIDEO" as const : "IMAGE" as const };
    },
    onSuccess: (next, variables) => {
      if (variables.revision !== generation.current) { URL.revokeObjectURL(next.preview); return; }
      if (media) URL.revokeObjectURL(media.preview);
      setMedia(next);
    },
    onError: (error: Error) =>
      notify("File not supported", { variant: "error", detail: error.message })
  });

  const publish = useMutation({
    mutationFn: () =>
      api.createProfileStory({
        media_url: mode === "text" ? "" : media!.url,
        title: mode === "text" ? Array.from(textStory.trim()).slice(0, 120).join("") : caption.trim(),
        editor: { type: mode === "text" ? "TEXT" : media!.kind, text: mode === "text" ? textStory.trim() : caption.trim(), backgroundColor: background, visibility, layers: [] },
        // A day either way; the difference is whether the profile keeps it afterwards.
        highlight: keep,
        expires_at: new Date(Date.now() + DAY_MS).toISOString()
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["stories-feed"] }),
        queryClient.invalidateQueries({ queryKey: ["profile-stories"] })
      ]);
      notify("Story published", {
        variant: "success",
        detail: keep ? "A day in the feed, then on your profile" : "Disappears after 24 hours"
      });
      reset();
      onOpenChange(false);
    },
    onError: (error: Error) =>
      notify("Couldn't publish story", { variant: "error", detail: error.message })
  });

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && publish.isPending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[115] bg-black/72 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[116] max-h-[calc(100dvh-24px)] w-[min(24rem,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-[24px] bg-[var(--surface)] p-4 shadow-[0_24px_70px_rgba(0,0,0,.66)] outline-none">
          <div className="flex items-center justify-between">
            <Dialog.Title className="m-0 text-[18px] font-extrabold leading-tight">
              New story
            </Dialog.Title>
            <Dialog.Close
              disabled={publish.isPending}
              className="inline-flex size-9 items-center justify-center rounded-full bg-[var(--surface-raised)] transition hover:brightness-125"
              aria-label="Close"
            >
              <X size={18} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mb-0 mt-1 text-[13px] leading-5 text-[var(--muted)]">
            A photo, video or text for a day.
          </Dialog.Description>

          <div className="mt-3 flex gap-2" role="group" aria-label="Story format">
            {([['media', 'Photo or video'], ['text', 'Text story']] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={mode === value} disabled={upload.isPending || publish.isPending}
                onClick={() => setMode(value)} className="min-h-11 flex-1 rounded-full border-0 px-3 text-sm font-semibold"
                style={{ background: mode === value ? 'var(--primary-dim)' : 'var(--surface-raised)', color: mode === value ? 'var(--primary-strong)' : 'var(--muted)' }}>
                {label}
              </button>
            ))}
          </div>

          <input
            ref={picker}
            type="file"
            accept="image/*,video/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) upload.mutate({ file, revision: generation.current });
            }}
          />

          {mode === "text" ? (
            <div className="mx-auto mt-3 aspect-[9/16] h-[32vh] max-h-[20rem] max-w-full overflow-hidden rounded-[16px]">
              <StoryCanvas url="" alt="Text story preview" editor={{ type: "TEXT", text: textStory || "Your story", backgroundColor: background }} />
            </div>
          ) : <button
            type="button"
            onClick={() => picker.current?.click()}
            disabled={upload.isPending || publish.isPending}
            className="relative mx-auto mt-3 block aspect-[9/16] h-[32vh] max-h-[20rem] max-w-full overflow-hidden rounded-[16px] border-0 bg-[var(--surface-raised)] p-0 transition hover:brightness-110 disabled:opacity-70"
            aria-label={media ? "Replace file" : "Choose a photo or video"}
          >
            {media ? (
              <StoryCanvas url={media.preview} alt="Story preview" muted editor={{ type: media.kind, text: caption, backgroundColor: background }} />
            ) : (
              <span className="grid h-full w-full place-items-center gap-1.5 px-6 text-center">
                <span>
                  {upload.isPending ? (
                    <Loader2 size={26} className="mx-auto animate-spin text-[var(--muted)]" />
                  ) : (
                    <ImagePlus size={26} className="mx-auto text-[var(--muted)]" />
                  )}
                  <span className="mt-2 block text-[15px] font-bold">
                    {upload.isPending ? "Uploading…" : "Choose a photo or video"}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-[var(--dim)]">
                    Vertical looks best
                  </span>
                </span>
              </span>
            )}
            {media && upload.isPending ? (
              <span className="absolute inset-0 grid place-items-center bg-black/45">
                <Loader2 size={24} className="animate-spin text-white" />
              </span>
            ) : null}
          </button>}

          {mode === "text" ? (
            <>
              <textarea value={textStory} onChange={(event) => setTextStory(event.target.value)} maxLength={2000} rows={3}
                disabled={publish.isPending} placeholder="Story text" aria-label="Story text"
                className="mt-3 w-full resize-y rounded-[12px] border-0 bg-[var(--surface-raised)] px-3 py-2 text-base outline-none placeholder:text-[var(--dim)] focus-visible:ring-2 focus-visible:ring-[var(--primary)]" />
              <label className="mt-2 flex min-h-11 items-center justify-between gap-3 text-sm text-[var(--muted)]">
                Background color
                <input type="color" value={background} onChange={(event) => setBackground(event.target.value)} disabled={publish.isPending} aria-label="Background color" className="h-9 w-12 cursor-pointer border-0 bg-transparent" />
              </label>
            </>
          ) : <input
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            maxLength={CAPTION_MAX}
            disabled={publish.isPending}
            placeholder="Caption"
            aria-label="Story caption"
            className="mt-3 min-h-11 w-full rounded-[12px] border-0 bg-[var(--surface-raised)] px-3 text-base outline-none placeholder:text-[var(--dim)] focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          />}

          <label className="mt-2 block text-sm text-[var(--muted)]">
            Story audience
            <select value={visibility} onChange={(event) => setVisibility(event.target.value as "PUBLIC" | "FOLLOWERS")} disabled={publish.isPending}
              className="mt-1 min-h-11 w-full rounded-[12px] border-0 bg-[var(--surface-raised)] px-3 text-base text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]">
              <option value="PUBLIC">Everyone who can view my profile</option>
              <option value="FOLLOWERS">Followers only</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => setKeep((current) => !current)}
            aria-pressed={keep}
            disabled={publish.isPending}
            className="mt-2 flex w-full items-center gap-2.5 rounded-[12px] border-0 bg-[var(--surface-raised)] px-3 py-2.5 text-left transition hover:brightness-110"
          >
            {keep ? (
              <Pin size={17} className="flex-none text-[var(--primary-strong)]" />
            ) : (
              <Clock size={17} className="flex-none text-[var(--muted)]" />
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold">
                {keep ? "Keep on profile" : "24 hours only"}
              </span>
              <span className="block text-[12px] text-[var(--dim)]">
                {keep
                  ? "After a day the story stays on your page"
                  : "The story disappears after a day"}
              </span>
            </span>
          </button>

          <button
            type="button"
            disabled={(mode === "text" ? !textStory.trim() : !media) || upload.isPending || publish.isPending}
            onClick={() => publish.mutate()}
            className="mt-3 flex min-h-[46px] w-full items-center justify-center rounded-full border-0 bg-[var(--primary)] px-4 font-bold text-white transition active:scale-[0.98] disabled:opacity-60"
          >
            {publish.isPending ? "Publishing…" : "Publish"}
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
