"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type CSSProperties } from "react";
import { ImageIcon, NotebookPen, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { profileTheme } from "@/lib/profile-color";
import type { User } from "@/lib/types";
import { PostCard } from "../feed/post-card";
import { useToast } from "../ui/toast";
import { UserAvatar } from "../user-avatar";

/**
 * A profile's wall, as on the reference: what other people wrote here, newest first, each note
 * tinted in its author's own colour, and a card to add one — for whoever the owner lets write.
 */
export function ProfileWall({ profile, me }: { profile: User; me?: User | null }) {
  const { t } = useLocale();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const username = profile.username;
  const wall = useQuery({ queryKey: ["wall", username], queryFn: () => api.feed({ wall: username, limit: 50 }) });
  const [text, setText] = useState("");
  const [picture, setPicture] = useState<{ url: string; preview: string } | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);

  const upload = useMutation({
    mutationFn: (file: File) => api.uploadPostMedia(file),
    onSuccess: (uploaded, file) => setPicture({ url: uploaded.url, preview: URL.createObjectURL(file) }),
    onError: (error: Error) => notify(t("Couldn't upload the picture"), { variant: "error", detail: error.message })
  });
  const publish = useMutation({
    mutationFn: () =>
      api.createPost(text.trim(), picture ? [picture.url] : undefined, null, null, null, false, null, { wallUsername: username }),
    onSuccess: async () => {
      setText("");
      if (picture) URL.revokeObjectURL(picture.preview);
      setPicture(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["wall", username] }),
        queryClient.invalidateQueries({ queryKey: ["profile", username] })
      ]);
    },
    onError: (error: Error) => notify(t("Couldn't publish on the wall"), { variant: "error", detail: error.message })
  });

  const posts = wall.data ?? [];
  const count = profile.wall_count ?? posts.length;
  return (
    <div className="grid gap-3 px-3 pb-6 pt-4 sm:px-4">
      <p className="wall-heading">
        {t("Wall")} · {count} {t(count === 1 ? "post" : "posts")}
      </p>
      {profile.can_post_on_wall && me ? (
        <form
          className="wall-composer"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) publish.mutate();
          }}
        >
          <UserAvatar src={me.avatar_url} name={me.display_name} size={42} ringColor="transparent" />
          <div className="min-w-0 flex-1">
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={2000}
              rows={text.length > 80 ? 3 : 1}
              placeholder={t("Write something on the wall…")}
              aria-label={t("Write something on the wall…")}
              className="wall-input"
            />
            {picture ? (
              <span className="relative mt-2 inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of an upload */}
                <img src={picture.preview} alt="" className="h-24 rounded-[14px] object-cover" />
                <button
                  type="button"
                  className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-black/60 text-white"
                  onClick={() => setPicture(null)}
                  aria-label={t("Remove")}
                >
                  <X size={14} />
                </button>
              </span>
            ) : null}
            <div className="mt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                className="wall-tool"
                onClick={() => picker.current?.click()}
                disabled={upload.isPending}
                aria-label={t("Add a picture")}
              >
                <ImageIcon size={19} />
              </button>
              <input
                ref={picker}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) upload.mutate(file);
                }}
              />
              <button type="submit" className="wall-publish" disabled={!text.trim() || publish.isPending}>
                {publish.isPending ? t("Publishing…") : t("Publish")}
              </button>
            </div>
          </div>
        </form>
      ) : null}
      {wall.isLoading ? (
        <div className="grid gap-3">
          <div className="skeleton h-28 rounded-[20px]" />
          <div className="skeleton h-28 rounded-[20px]" />
        </div>
      ) : posts.length ? (
        posts.map((post) => {
          const theme = profileTheme(post.author.profile_color);
          const tinted = theme.slug !== "default";
          return (
            <div
              key={post.id}
              className="wall-post"
              data-tinted={tinted ? "true" : "false"}
              style={{ "--wall-tint": tinted ? theme.to : "transparent" } as CSSProperties}
            >
              <PostCard post={post} />
            </div>
          );
        })
      ) : (
        <div className="wall-empty">
          <NotebookPen size={26} />
          <span>{profile.can_post_on_wall ? t("Nobody has written here yet — be the first.") : t("Nothing on the wall yet.")}</span>
        </div>
      )}
    </div>
  );
}
