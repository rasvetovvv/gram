"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Camera, ImageIcon, ScanLine } from "@/components/icons";
import { useLocale } from "@/lib/i18n";

function localProfilePath(value: string) {
  try {
    const url = new URL(value);
    if (url.origin === window.location.origin && /^\/u\/[a-z0-9_]+\/?$/i.test(url.pathname)) {
      return url.pathname;
    }
  } catch {
    return null;
  }
  return null;
}

function readFrame(source: CanvasImageSource, width: number, height: number, canvas: HTMLCanvasElement) {
  const scale = Math.min(1, 960 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export function ProfileQrScanner() {
  const { t } = useLocale();
  const webcam = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const video = webcam.current;
    const canvas = document.createElement("canvas");

    async function start() {
      try {
        const { default: decode } = await import("jsqr");
        if (disposed || !video) return;
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
        if (disposed) { stream.getTracks().forEach((track) => track.stop()); return; }
        video.srcObject = stream;
        await video.play();
        if (disposed) return;
        timer = window.setInterval(() => {
          if (video.readyState < 2) return;
          const pixels = readFrame(video, video.videoWidth, video.videoHeight, canvas);
          const decoded = pixels && decode(pixels.data, pixels.width, pixels.height);
          if (!decoded) return;
          const path = localProfilePath(decoded.data);
          setResult(path);
          setStatus(path ? "" : "This QR code does not point to a GRAM profile on this site.");
          setActive(false);
        }, 200);
      } catch {
        if (disposed) return;
        setStatus("Couldn't start the camera. You can scan an image instead.");
        setActive(false);
      }
    }

    void start();
    return () => {
      disposed = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [active]);

  async function scanImage(file: File) {
    setActive(false);
    setResult(null);
    setStatus("Scanning…");
    try {
      const { default: decode } = await import("jsqr");
      const image = await createImageBitmap(file);
      let pixels: ImageData | null;
      try {
        pixels = readFrame(image, image.width, image.height, document.createElement("canvas"));
      } finally {
        image.close();
      }
      const decoded = pixels && decode(pixels.data, pixels.width, pixels.height);
      const path = decoded ? localProfilePath(decoded.data) : null;
      setResult(path);
      setStatus(path ? "" : decoded ? "This QR code does not point to a GRAM profile on this site." : "No QR code found in this image.");
    } catch {
      setStatus("Couldn't read the image.");
    }
  }

  return (
    <div className="mx-auto grid max-w-[390px] gap-3 text-center">
      <div className="relative mx-auto grid aspect-square w-full max-w-[280px] place-items-center overflow-hidden rounded-2xl bg-[var(--surface-raised)] text-[var(--muted)]">
        {active ? <video ref={webcam} muted playsInline className="h-full w-full object-cover" /> : <ScanLine size={52} />}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="quiet-button" onClick={() => {
          setResult(null);
          setStatus("");
          setActive(!active);
        }}><Camera size={17} />{t(active ? "Stop camera" : "Use camera")}</button>
        <label className="quiet-button cursor-pointer focus-within:outline-2 focus-within:outline-[var(--primary)]">
          <ImageIcon size={17} />{t("Scan image")}
          <input type="file" className="sr-only" accept="image/*" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void scanImage(file);
          }} />
        </label>
      </div>
      {status ? <p role="status" className="m-0 text-sm text-[var(--muted)]">{t(status)}</p> : null}
      {result ? <Link href={result} className="signal-button">{t("Open profile")}</Link> : null}
    </div>
  );
}
