"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "@/components/icons";

/**
 * Voice messages: the recorder the composer drives, and the bubble that plays one back.
 *
 * The recorder samples the microphone's loudness while it records, so the waveform is known the
 * moment the message is sent — the bubble never has to download and decode the audio just to
 * draw itself. The server keeps the bars beside the file (0..31 each).
 */

const BARS = 48;
const SAMPLE_MS = 70;

export type VoiceTake = { blob: Blob; durationMs: number; peaks: number[] };

/** Whichever container this browser can record: Opus in WEBM where it can, AAC in MP4 on Safari. */
function recorderMime() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

/** A long run of loudness samples, folded into a fixed number of bars on a 0..31 scale. */
export function foldPeaks(levels: number[], bars = BARS): number[] {
  if (!levels.length) return [];
  const loudest = Math.max(...levels, 0.0001);
  return Array.from({ length: bars }, (_, index) => {
    const from = Math.floor((index * levels.length) / bars);
    const to = Math.max(from + 1, Math.floor(((index + 1) * levels.length) / bars));
    const slice = levels.slice(from, to);
    const peak = slice.length ? Math.max(...slice) : 0;
    return Math.max(2, Math.round((peak / loudest) * 31));
  });
}

export function useVoiceRecorder() {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState<number[]>([]);
  const parts = useRef<{
    recorder: MediaRecorder;
    stream: MediaStream;
    context: AudioContext;
    chunks: Blob[];
    levels: number[];
    started: number;
    timer: ReturnType<typeof setInterval>;
  } | null>(null);

  const cleanup = useCallback(() => {
    const current = parts.current;
    if (!current) return;
    clearInterval(current.timer);
    current.stream.getTracks().forEach((track) => track.stop());
    void current.context.close().catch(() => undefined);
    parts.current = null;
    setRecording(false);
    setLive([]);
    setElapsed(0);
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const start = useCallback(async () => {
    const mime = recorderMime();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser cannot record audio");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const buffer = new Uint8Array(analyser.fftSize);
    const chunks: Blob[] = [];
    const levels: number[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    const started = performance.now();
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(buffer);
      let sum = 0;
      for (const value of buffer) {
        const centred = (value - 128) / 128;
        sum += centred * centred;
      }
      const level = Math.sqrt(sum / buffer.length);
      levels.push(level);
      setLive((previous) => [...previous.slice(-39), level]);
      setElapsed(performance.now() - started);
    }, SAMPLE_MS);
    recorder.start(250);
    parts.current = { recorder, stream, context, chunks, levels, started, timer };
    setRecording(true);
  }, []);

  const finish = useCallback(
    () =>
      new Promise<VoiceTake | null>((resolve) => {
        const current = parts.current;
        if (!current) {
          resolve(null);
          return;
        }
        const durationMs = Math.round(performance.now() - current.started);
        current.recorder.onstop = () => {
          const blob = new Blob(current.chunks, { type: current.recorder.mimeType || "audio/webm" });
          const peaks = foldPeaks(current.levels);
          cleanup();
          resolve(durationMs >= 400 && blob.size ? { blob, durationMs, peaks } : null);
        };
        current.recorder.stop();
      }),
    [cleanup]
  );

  const cancel = useCallback(() => {
    const current = parts.current;
    if (!current) return;
    current.recorder.onstop = null;
    if (current.recorder.state !== "inactive") current.recorder.stop();
    cleanup();
  }, [cleanup]);

  return { recording, elapsed, live, start, finish, cancel };
}

export function clock(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Bars for a message that arrived without any (an old client): steady, derived from its url. */
function fallbackPeaks(seed: string) {
  let value = 7;
  return Array.from({ length: BARS }, (_, index) => {
    value = (value * 31 + seed.charCodeAt(index % seed.length)) % 997;
    return 6 + (value % 22);
  });
}

/**
 * A voice message in the thread: a round play button, the waveform filling in as it plays, and
 * the time — the total at rest, what is left while it plays. Tapping the waveform seeks.
 */
export function VoiceMessage({
  url,
  durationMs,
  peaks,
  mine
}: {
  url: string;
  durationMs: number | null | undefined;
  peaks: number[] | null | undefined;
  mine: boolean;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const total = durationMs ?? 0;
  const bars = useMemo(() => (peaks && peaks.length ? peaks : fallbackPeaks(url)), [peaks, url]);

  useEffect(() => {
    const player = new Audio(url);
    player.preload = "none";
    audio.current = player;
    let frame = 0;
    const tick = () => {
      const length = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : total / 1000;
      setProgress(length ? Math.min(1, player.currentTime / length) : 0);
      frame = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      frame = requestAnimationFrame(tick);
    };
    const onStop = () => {
      setPlaying(false);
      cancelAnimationFrame(frame);
    };
    const onEnd = () => {
      onStop();
      setProgress(0);
    };
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onStop);
    player.addEventListener("ended", onEnd);
    return () => {
      cancelAnimationFrame(frame);
      player.pause();
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onStop);
      player.removeEventListener("ended", onEnd);
      audio.current = null;
    };
  }, [url, total]);

  const toggle = () => {
    const player = audio.current;
    if (!player) return;
    // One voice at a time, as in the reference: starting this one stops any other.
    document.querySelectorAll("audio").forEach((other) => other !== player && other.pause());
    window.dispatchEvent(new CustomEvent("gram:voice-play", { detail: url }));
    if (player.paused) void player.play().catch(() => setPlaying(false));
    else player.pause();
  };

  useEffect(() => {
    const onOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== url) audio.current?.pause();
    };
    window.addEventListener("gram:voice-play", onOther);
    return () => window.removeEventListener("gram:voice-play", onOther);
  }, [url]);

  const seek = (event: React.PointerEvent<HTMLSpanElement>) => {
    const player = audio.current;
    if (!player) return;
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const length = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : total / 1000;
    player.currentTime = ratio * length;
    setProgress(ratio);
    if (player.paused) toggle();
  };

  const shown = playing || progress > 0 ? total * (1 - progress) : total;
  return (
    <span className="voice-msg" data-mine={mine ? "true" : "false"}>
      <button type="button" className="voice-play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
        {playing ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" />}
      </button>
      <span className="voice-body">
        <span className="voice-wave" onPointerDown={seek} role="slider" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Position">
          {bars.map((bar, index) => (
            <i
              key={index}
              style={{ height: `${Math.max(12, (bar / 31) * 100)}%` }}
              data-played={index / bars.length < progress ? "true" : "false"}
            />
          ))}
        </span>
        <span className="voice-time">{clock(shown)}</span>
      </span>
    </span>
  );
}
