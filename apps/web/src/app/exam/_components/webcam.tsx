"use client";
import * as React from "react";
import { Camera, CameraOff } from "lucide-react";
import { cn } from "@/lib/utils";

export type WebcamHandle = { capture: (width?: number, quality?: number) => string | null; stream: MediaStream | null };
export type WebcamStatus = { camera: boolean; mic: boolean; error?: string; simulated?: boolean };

/**
 * Test-mode camera: an animated synthetic feed (face outline + clock) drawn on a canvas. Used only while the mock
 * proctoring provider is active and no real camera is available, so the proctored flow can be tested end to end.
 * Every frame differs (the clock), so each captured photo is unique, as with a real camera.
 */
function startSimulatedCamera(): { stream: MediaStream; stop: () => void } {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 480;
  const ctx = c.getContext("2d");
  const draw = () => {
    if (!ctx) return;
    const t = Date.now() / 1000;
    const g = ctx.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0, "#3e6a9e");
    g.addColorStop(1, "#24456f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, c.height);
    const x = 320 + Math.sin(t * 0.8) * 8;
    ctx.fillStyle = "#eadbc4";
    ctx.beginPath();
    ctx.ellipse(x, 215, 95, 120, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 160, 360, 320, 140);
    ctx.fillStyle = "#2a1a14";
    ctx.beginPath();
    ctx.arc(x - 35, 200, 9, 0, Math.PI * 2);
    ctx.arc(x + 35, 200, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 30, 268, 60, 6);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, c.width, 44);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText("SIMULATED CAMERA · TEST MODE", 16, 29);
    ctx.font = "16px monospace";
    ctx.fillText(new Date().toLocaleTimeString("en-IN", { hour12: false }), c.width - 100, 29);
  };
  draw();
  const timer = window.setInterval(draw, 200);
  const stream = (c as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(5);
  return { stream, stop: () => { window.clearInterval(timer); stream.getTracks().forEach((tr) => tr.stop()); } };
}

/**
 * Small webcam preview. Requests camera (+ optional mic) on mount; exposes `capture()` through the ref.
 * `allowSimulated`: when the camera is missing or blocked, fall back to the synthetic test-mode feed (mock proctoring only).
 */
export const Webcam = React.forwardRef<WebcamHandle, { className?: string; audio?: boolean; onStatus?: (s: WebcamStatus) => void; muted?: boolean; allowSimulated?: boolean }>(
  ({ className, audio = false, onStatus, muted = true, allowSimulated = false }, ref) => {
    const videoRef = React.useRef<HTMLVideoElement>(null);
    const streamRef = React.useRef<MediaStream | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [ready, setReady] = React.useState(false);
    const [simulated, setSimulated] = React.useState(false);

    React.useEffect(() => {
      let cancelled = false;
      let stopSim: (() => void) | null = null;
      (async () => {
        try {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error("No camera API in this browser");
          const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play().catch(() => {});
          }
          setReady(true);
          onStatus?.({ camera: stream.getVideoTracks().length > 0, mic: stream.getAudioTracks().length > 0 });
        } catch (e) {
          const msg = (e as Error)?.message ?? "Camera unavailable";
          if (allowSimulated && !cancelled) {
            const sim = startSimulatedCamera();
            stopSim = sim.stop;
            streamRef.current = sim.stream;
            if (videoRef.current) {
              videoRef.current.srcObject = sim.stream;
              await videoRef.current.play().catch(() => {});
            }
            setSimulated(true);
            setReady(true);
            onStatus?.({ camera: true, mic: true, simulated: true, error: `Test mode: simulated camera (${msg})` });
            return;
          }
          setError(msg);
          onStatus?.({ camera: false, mic: false, error: msg });
        }
      })();
      return () => {
        cancelled = true;
        stopSim?.();
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [audio, allowSimulated]);

    React.useImperativeHandle(ref, () => ({
      get stream() {
        return streamRef.current;
      },
      capture(width = 480, quality = 0.7) {
        const v = videoRef.current;
        if (!v || !v.videoWidth) return null;
        const scale = width / v.videoWidth;
        const c = document.createElement("canvas");
        c.width = width;
        c.height = Math.round(v.videoHeight * scale);
        const ctx = c.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(v, 0, 0, c.width, c.height);
        return c.toDataURL("image/jpeg", quality);
      },
    }));

    return (
      <div className={cn("relative overflow-hidden rounded-xl bg-ink", className)}>
        <video ref={videoRef} muted={muted} playsInline autoPlay className={cn("h-full w-full object-cover", !ready && "opacity-0")} aria-label="Webcam preview" />
        {!ready ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs text-white/80">
            {error ? <CameraOff className="h-6 w-6 text-destructive" /> : <Camera className="h-6 w-6 animate-pulse" />}
            <span className="px-2 text-center">{error ? "Camera blocked" : "Starting camera…"}</span>
          </div>
        ) : (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-white"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> {simulated ? "SIMULATED" : "LIVE"}</span>
        )}
      </div>
    );
  },
);
Webcam.displayName = "Webcam";
