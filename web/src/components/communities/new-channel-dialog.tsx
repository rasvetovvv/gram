"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Camera, Check, X } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";

/** The catalog's topics, stored in Russian as the reference stores them. */
const TOPICS = [
  { value: "Новости", en: "News" },
  { value: "Технологии", en: "Tech" },
  { value: "Игры", en: "Games" },
  { value: "Музыка", en: "Music" },
  { value: "Кино", en: "Movies" },
  { value: "Юмор", en: "Humor" },
  { value: "Блоги", en: "Blogs" },
  { value: "Крипта", en: "Crypto" },
  { value: "Спорт", en: "Sports" },
  { value: "Образование", en: "Education" },
  { value: "Искусство", en: "Art" },
  { value: "Бизнес", en: "Business" }
] as const;

const SLUG = /^[a-z][a-z0-9_]{2,31}$/;
const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya"
};

/** Only what an address may hold: lower-case Latin, digits and _, at most 32. */
function cleanSlug(raw: string) {
  return raw.toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "").slice(0, 32);
}

/** A first suggestion from the name, Cyrillic spelled out in Latin. */
function slugFromTitle(title: string) {
  const latin = [...title.toLowerCase()].map((char) => TRANSLIT[char] ?? char).join("");
  return cleanSlug(latin.replace(/\s+/g, "_")).replace(/^[^a-z]+/, "").replace(/_+/g, "_");
}

/**
 * «Новый канал», as the reference draws it: a picture, a live preview of the name and address,
 * three fields in one group, the address checked while it is typed, and a topic for the catalog.
 */
export function NewChannelDialog({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="nc-overlay" />
        <Dialog.Content className="nc-panel" aria-describedby={undefined}>
          <div className="nc-head">
            <Dialog.Title className="nc-title">{t("New channel")}</Dialog.Title>
            <Dialog.Close className="nc-close" aria-label={t("Close")}>
              <X size={18} />
            </Dialog.Close>
          </div>
          <NewChannelForm onDone={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function NewChannelForm({ onDone }: { onDone: () => void }) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const picker = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [topic, setTopic] = useState<string | null>(null);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [checked, setChecked] = useState("");

  // The address is asked about once typing pauses, not on every key.
  useEffect(() => {
    const timer = setTimeout(() => setChecked(slug), 350);
    return () => clearTimeout(timer);
  }, [slug]);
  useEffect(() => () => {
    if (picture) URL.revokeObjectURL(picture.url);
  }, [picture]);

  const wellFormed = SLUG.test(checked);
  const availability = useQuery({
    queryKey: ["slug-available", checked],
    queryFn: () => api.channelSlugAvailable(checked),
    enabled: wellFormed,
    staleTime: 15_000
  });
  const settled = checked === slug && wellFormed && availability.data?.slug === checked;
  const free = settled && availability.data?.available === true;
  const taken = settled && availability.data?.available === false ? availability.data.reason : null;
  const malformed = slug.length >= 3 && !SLUG.test(slug)
    ? t("The link starts with a letter: Latin letters, digits and _.")
    : null;

  const create = useMutation({
    mutationFn: async () => {
      const channel = await api.createCommunity({
        slug,
        title: title.trim(),
        description: description.trim(),
        category: topic
      });
      if (picture) {
        // The channel exists either way; a picture that fails can be set again in its settings.
        try {
          return await api.uploadCommunityAvatar(channel.slug, picture.file);
        } catch {
          return channel;
        }
      }
      return channel;
    },
    onSuccess: async (channel) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["my-communities"] })
      ]);
      onDone();
      router.push(`/c/${channel.slug}`);
    }
  });

  const ready = title.trim().length > 0 && free && !create.isPending;
  const topicName = (value: string, en: string) => (locale === "ru" ? value : en);

  return (
    <form
      className="nc-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) create.mutate();
      }}
    >
      <div className="nc-body">
        <div className="nc-hero">
          <button
            type="button"
            className="nc-avatar"
            aria-label={t("Channel picture")}
            onClick={() => picker.current?.click()}
          >
            {picture ? (
              picture.file.type.startsWith("video/") ? (
                <video src={picture.url} autoPlay muted loop playsInline />
              ) : (
                <Image src={picture.url} alt="" fill unoptimized sizes="96px" />
              )
            ) : (
              <Camera size={30} />
            )}
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) setPicture({ file, url: URL.createObjectURL(file) });
            }}
          />
          <strong className="nc-preview-name">{title.trim() || t("Channel name")}</strong>
          <span className="nc-preview-meta">
            @{slug || t("link")} • {t("channel")}
          </span>
        </div>

        <div className="nc-group">
          <label className="nc-row">
            <span className="nc-label">{t("Channel title")}</span>
            <input
              autoFocus
              value={title}
              maxLength={100}
              placeholder={t("For example: GRAM News")}
              onChange={(event) => {
                setTitle(event.target.value);
                if (!slugTouched) setSlug(slugFromTitle(event.target.value));
              }}
            />
          </label>
          <label className="nc-row">
            <span className="nc-label">
              {t("Public link")}
              {free ? (
                <span className="nc-free">
                  <Check size={12} weight="bold" /> {t("free link")}
                </span>
              ) : wellFormed && slug === checked && availability.isFetching ? (
                <span className="nc-checking">{t("Checking…")}</span>
              ) : null}
            </span>
            <span className="nc-slug">
              <span aria-hidden>@</span>
              <input
                value={slug}
                maxLength={32}
                placeholder="gramnews"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={Boolean(taken || malformed)}
                onChange={(event) => {
                  setSlugTouched(true);
                  setSlug(cleanSlug(event.target.value));
                }}
              />
            </span>
          </label>
          <label className="nc-row">
            <span className="nc-label">
              {t("Description")}
              <span className="nc-count">{description.length}/500</span>
            </span>
            <textarea
              rows={3}
              value={description}
              maxLength={500}
              placeholder={t("What is your channel about?")}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
        </div>
        {taken || malformed ? (
          <p className="nc-note nc-note--error" role="alert">{taken || malformed}</p>
        ) : (
          <p className="nc-note">
            {t("Link: 3–32 characters — Latin letters, digits and _. People find the channel by it in search.")}
          </p>
        )}

        <p className="nc-section">{t("Topic")}</p>
        <div className="nc-topics" role="radiogroup" aria-label={t("Topic")}>
          {TOPICS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="radio"
              aria-checked={topic === item.value}
              className="nc-topic"
              onClick={() => setTopic((current) => (current === item.value ? null : item.value))}
            >
              {topicName(item.value, item.en)}
            </button>
          ))}
        </div>
        <p className="nc-note">{t("The topic puts the channel into the catalog's collections.")}</p>
      </div>

      <div className="nc-foot">
        {create.isError ? (
          <p className="nc-note nc-note--error" role="alert">
            {create.error instanceof Error ? create.error.message : t("Couldn't create the channel")}
          </p>
        ) : null}
        <button type="submit" className="nc-submit" disabled={!ready}>
          {create.isPending ? t("Creating…") : t("Create channel")}
        </button>
      </div>
    </form>
  );
}
