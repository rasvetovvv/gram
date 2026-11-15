"use client";

import { motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Send, Trash2, VolumeX } from "@/components/icons";
import { useLocale } from "@/lib/i18n";
import { clock } from "./voice";

/**
 * Video circles, as in the reference: up to a minute from the front camera, drawn round in the
 * thread. A circle plays silently on a loop as soon as it is on screen; a tap restarts it with
 * sound and a ring that fills as it plays, a second tap pauses it.
 */

export const ROUND_MAX_MS = 60_000;
const RING = 2 * Math.PI * 48;

export type RoundTake = { blob: Blob; durationMs: number };

/** The best container this browser can record video into: VP9 or VP8 in WEBM, MP4 on Safari. */
function videoMime() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const type of ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

/**
 * The recorder: a round live preview over the dimmed chat, a ring counting down the minute, and
 * two buttons — throw it away or send it. Recording starts as soon as the camera answers and a
 * full minute sends itself.
 */
export function RoundRecorder({ onSend, onClose }: { onSend: (take: RoundTake) => void; onClose: () => void }) {
  const { t } = useLocale();
  const preview = useRef<HTMLVideoElement | null>(null);
  const [phase, setPhase] = useState<"starting" | "recording" | "failed">("starting");
  const [problem, setProblem] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const session = useRef<{
    stream: MediaStream;
    recorder: MediaRecorder;
    chunks: Blob[];
    started: number;
    timer: ReturnType<typeof setInterval>;
  } | null>(null);
  // Held in refs so the auto-stop at a minute calls the latest handlers without restarting the camera.
  const sendRef = useRef(onSend);
  const closeRef = useRef(onClose);
  useEffect(() => {
    sendRef.current = onSend;
    closeRef.current = onClose;
  }, [onSend, onClose]);

  const stopAll = useCallback(() => {
    const current = session.current;
    if (!current) return;
    clearInterval(current.timer);
    current.stream.getTracks().forEach((track) => track.stop());
    session.current = null;
  }, []);

  const finish = useCallback(() => {
    const current = session.current;
    if (!current) return;
    const durationMs = Math.min(ROUND_MAX_MS, Math.round(performance.now() - current.started));
    current.recorder.onstop = () => {
      const blob = new Blob(current.chunks, { type: current.recorder.mimeType || "video/webm" });
      stopAll();
      if (durationMs >= 600 && blob.size) sendRef.current({ blob, durationMs });
      closeRef.current();
    };
    if (current.recorder.state !== "inactive") current.recorder.stop();
  }, [stopAll]);

  const cancel = useCallback(() => {
    const current = session.current;
    if (current) {
      current.recorder.onstop = null;
      if (current.recorder.state !== "inactive") current.recorder.stop();
    }
    stopAll();
    closeRef.current();
  }, [stopAll]);

  useEffect(() => {
    let cancelled = false;
    const mime = videoMime();
    const begin = async () => {
      if (mime === null || !navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot record video");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } },
        audio: { echoCancellation: true, noiseSuppression: true }
      });
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      if (preview.current) {
        preview.current.srcObject = stream;
        void preview.current.play().catch(() => undefined);
      }
      const recorder = new MediaRecorder(stream, {
        ...(mime ? { mimeType: mime } : {}),
        videoBitsPerSecond: 900_000,
        audioBitsPerSecond: 64_000
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      const started = performance.now();
      const timer = setInterval(() => {
        const spent = performance.now() - started;
        setElapsed(spent);
        if (spent >= ROUND_MAX_MS) finish();
      }, 100);
      recorder.start(500);
      session.current = { stream, recorder, chunks, started, timer };
      setPhase("recording");
    };
    begin().catch((error: unknown) => {
      if (cancelled) return;
      setProblem(error instanceof Error ? error.message : String(error));
      setPhase("failed");
    });
    return () => {
      cancelled = true;
      const current = session.current;
      if (current) {
        current.recorder.onstop = null;
        if (current.recorder.state !== "inactive") current.recorder.stop();
      }
      stopAll();
    };
    // The camera starts once per open recorder; `finish` and `stopAll` never change identity.
  }, [finish, stopAll]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancel]);

  const share = Math.min(1, elapsed / ROUND_MAX_MS);
  return createPortal(
    <motion.div
      className="round-recorder"
      role="dialog"
      aria-modal="true"
      aria-label={t("Video message")}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.div
        className="round-stage"
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 24 }}
      >
        <video ref={preview} className="round-live" muted playsInline autoPlay />
        <svg className="round-ring" viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r="48" className="round-ring-track" />
          <circle cx="50" cy="50" r="48" className="round-ring-fill" style={{ strokeDasharray: RING, strokeDashoffset: RING * (1 - share) }} />
        </svg>
        {phase === "starting" ? <span className="round-hint">{t("Waiting for the camera…")}</span> : null}
        {phase === "failed" ? (
          <span className="round-hint">
            {t("Couldn't start the camera")}
            {problem ? <small>{t(problem)}</small> : null}
          </span>
        ) : null}
      </motion.div>
      <div className="round-status">
        {phase === "recording" ? <span className="voice-dot" aria-hidden /> : null}
        <span className="tabular">{clock(elapsed)}</span>
        <span className="text-white/45">/ {clock(ROUND_MAX_MS)}</span>
      </div>
      <div className="round-controls">
        <button type="button" className="round-cancel" onClick={cancel} aria-label={t("Cancel recording")}>
          <Trash2 size={22} />
        </button>
        <button
          type="button"
          className="round-send"
          onClick={finish}
          disabled={phase !== "recording"}
          aria-label={t("Send")}
          style={{ background: "var(--chat-accent, var(--primary))" }}
        >
          <Send size={24} />
        </button>
      </div>
    </motion.div>,
    document.body
  );
}

/**
 * A video circle in the thread. Silent and looping while it is on screen; a tap plays it from the
 * start with sound and a ring; a tap while it plays pauses it; the end goes back to the loop.
 */
export function RoundVideoMessage({ url, durationMs }: { url: string; durationMs: number | null | undefined }) {
  const { t } = useLocale();
  const video = useRef<HTMLVideoElement | null>(null);
  const [mode, setMode] = useState<"loop" | "playing" | "paused">("loop");
  const [progress, setProgress] = useState(0);
  const [length, setLength] = useState((durationMs ?? 0) / 1000);

  const backToLoop = useCallback(() => {
    const node = video.current;
    setMode("loop");
    setProgress(0);
    if (!node) return;
    node.muted = true;
    node.loop = true;
    void node.play().catch(() => undefined);
  }, []);

  // Only circles on screen play: a long thread of them should not decode a dozen clips at once.
  useEffect(() => {
    const node = video.current;
    if (!node || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        if (node.paused && node.muted) void node.play().catch(() => undefined);
      } else if (!node.paused) {
        node.pause();
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // One sound at a time: another voice message or circle starting silences this one.
  useEffect(() => {
    const onOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== url && video.current && !video.current.muted) backToLoop();
    };
    window.addEventListener("gram:voice-play", onOther);
    return () => window.removeEventListener("gram:voice-play", onOther);
  }, [url, backToLoop]);

  useEffect(() => {
    if (mode !== "playing") return undefined;
    let frame = 0;
    const tick = () => {
      const node = video.current;
      if (node) {
        const total = Number.isFinite(node.duration) && node.duration > 0 ? node.duration : length;
        setProgress(total ? Math.min(1, node.currentTime / total) : 0);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [mode, length]);

  const toggle = (event: React.MouseEvent) => {
    event.stopPropagation();
    const node = video.current;
    if (!node) return;
    if (mode === "playing") {
      node.pause();
      setMode("paused");
      return;
    }
    document.querySelectorAll("audio").forEach((other) => other.pause());
    window.dispatchEvent(new CustomEvent("gram:voice-play", { detail: url }));
    if (mode === "loop") {
      node.currentTime = 0;
      node.loop = false;
      node.muted = false;
    }
    setMode("playing");
    void node.play().catch(() => backToLoop());
  };

  const left = mode === "loop" ? length * 1000 : length * 1000 * (1 - progress);
  return (
    <button type="button" className="round-msg" data-mode={mode} onClick={toggle} aria-label={mode === "playing" ? t("Pause") : t("Play")}>
      <video
        ref={video}
        src={url}
        className="round-msg-video"
        muted
        loop
        playsInline
        autoPlay
        preload="metadata"
        onLoadedMetadata={(event) => {
          const total = event.currentTarget.duration;
          if (Number.isFinite(total) && total > 0) setLength(total);
        }}
        onEnded={backToLoop}
      />
      <svg className="round-ring" viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="48" className="round-ring-fill" style={{ strokeDasharray: RING, strokeDashoffset: RING * (1 - progress), opacity: mode === "loop" ? 0 : 1 }} />
      </svg>
      <span className="round-msg-time">
        {clock(left)}
        {mode === "loop" ? <VolumeX size={12} weight="bold" /> : null}
      </span>
    </button>
  );
}
