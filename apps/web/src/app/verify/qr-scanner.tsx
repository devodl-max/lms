"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Camera, CameraOff } from "lucide-react";
import { Button } from "@/components/ui/button";

type Detector = { detect: (src: ImageBitmapSource) => Promise<{ rawValue: string }[]> };

/** Scans a certificate QR with the camera (BarcodeDetector API where available) and opens /verify/<token>. */
export function QrScanner() {
  const router = useRouter();
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [active, setActive] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window;

  React.useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
        const Ctor = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        const det = new Ctor({ formats: ["qr_code"] });
        timer = window.setInterval(async () => {
          if (!videoRef.current) return;
          try {
            const codes = await det.detect(videoRef.current);
            const raw = codes[0]?.rawValue;
            if (raw) {
              const token = raw.includes("/verify/") ? raw.split("/verify/")[1].split(/[?#]/)[0] : raw.trim();
              setActive(false);
              router.push(`/verify/${encodeURIComponent(token)}`);
            }
          } catch { /* keep scanning */ }
        }, 500);
      } catch (e) { setError((e as Error).message); setActive(false); }
    })();
    return () => { if (timer) window.clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [active, router]);

  if (!supported) return <p className="text-xs text-muted-foreground">Camera scanning needs a browser with the Barcode Detection API (Chrome/Edge on Android or desktop). Type the token instead.</p>;
  return (
    <div className="space-y-2">
      {active ? <video ref={videoRef} className="aspect-square w-full rounded-xl bg-ink object-cover" muted playsInline /> : null}
      <Button type="button" variant={active ? "outline" : "gold"} className="w-full" onClick={() => { setError(null); setActive((a) => !a); }}>{active ? <><CameraOff /> Stop camera</> : <><Camera /> Scan QR code</>}</Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
