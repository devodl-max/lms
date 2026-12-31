"use client";
/**
 * In-browser proctoring AI (SSU's own proctoring, ADAPTER_PROCTORING=inapp).
 *
 * Everything runs on the candidate's computer with MediaPipe (served from /proctoring, no CDN):
 *   - Face Landmarker, once a second: no face, more than one face, head turned away (against the candidate's own
 *     calibrated resting pose, so an off-centre webcam does not count as "looking away").
 *   - Object Detector, every 3 s: mobile phone, book / notes, a second person in view.
 *   - Microphone level: sustained voice-like sound well above the room's own background noise.
 * Each signal must persist before it is reported and each type has a cool-down, so a glance or a cough is not a flag.
 * Flags are indicators for a human reviewer, never a finding of misconduct on their own.
 */

export type AiEventType = "no_face" | "multiple_faces" | "gaze_away" | "phone_detected" | "object_detected" | "audio_detected";
export type AiEvent = { type: AiEventType; meta: Record<string, unknown> };
export type AiStatus = { ready: boolean; faces: number; error?: string; delegate?: "GPU" | "CPU" };

const BASE = "/proctoring";
const COOLDOWN_MS: Record<AiEventType, number> = { no_face: 30_000, multiple_faces: 30_000, gaze_away: 45_000, phone_detected: 30_000, object_detected: 45_000, audio_detected: 60_000 };

type Vision = typeof import("@mediapipe/tasks-vision");
type Models = { face: import("@mediapipe/tasks-vision").FaceLandmarker; objects: import("@mediapipe/tasks-vision").ObjectDetector; delegate: "GPU" | "CPU" };

let modelsPromise: Promise<Models> | null = null;

/** Load (once per page) the MediaPipe runtime and both models; GPU first, CPU if the GPU is unavailable. */
export function loadProctorModels(): Promise<Models> {
  if (!modelsPromise) {
    modelsPromise = (async () => {
      const vision: Vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
      const make = async (delegate: "GPU" | "CPU"): Promise<Models> => ({
        face: await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${BASE}/models/face_landmarker.task`, delegate },
          runningMode: "VIDEO",
          numFaces: 3,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
        }),
        objects: await vision.ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${BASE}/models/efficientdet_lite0.tflite`, delegate },
          runningMode: "VIDEO",
          scoreThreshold: 0.4,
          maxResults: 8,
          categoryAllowlist: ["cell phone", "book", "person"],
        }),
        delegate,
      });
      try {
        return await make("GPU");
      } catch {
        return await make("CPU");
      }
    })();
    modelsPromise.catch(() => { modelsPromise = null; });
  }
  return modelsPromise;
}

/** Head yaw / pitch in degrees from MediaPipe's 4×4 facial transformation matrix (column-major). */
function headPose(m: { data: number[] } | undefined): { yaw: number; pitch: number } | null {
  const d = m?.data;
  if (!d || d.length < 16) return null;
  const r20 = d[2]!, r21 = d[6]!, r22 = d[10]!;
  const yaw = (Math.asin(Math.max(-1, Math.min(1, -r20))) * 180) / Math.PI;
  const pitch = (Math.atan2(r21, r22) * 180) / Math.PI;
  return { yaw, pitch };
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : 0; };

/** Draw the current frame of a stream's video element into a JPEG data URL. */
export function grabFrame(video: HTMLVideoElement | null, width = 480, quality = 0.6): string | null {
  if (!video || !video.videoWidth) return null;
  const scale = Math.min(1, width / video.videoWidth);
  const c = document.createElement("canvas");
  c.width = Math.round(video.videoWidth * scale);
  c.height = Math.round(video.videoHeight * scale);
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

/** A muted, hidden video element playing a stream (for frame grabs and detection). */
export async function videoFor(stream: MediaStream): Promise<HTMLVideoElement> {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.srcObject = stream;
  await v.play().catch(() => {});
  if (!v.videoWidth) await new Promise<void>((res) => { v.onloadeddata = () => res(); setTimeout(res, 3000); });
  return v;
}

export type Monitor = { stop: () => void; snapshot: (width?: number) => string | null };

export async function startMonitor(camera: MediaStream, onEvent: (e: AiEvent) => void, onStatus?: (s: AiStatus) => void): Promise<Monitor> {
  const video = await videoFor(camera);
  let models: Models;
  try {
    models = await loadProctorModels();
  } catch (e) {
    onStatus?.({ ready: false, faces: 0, error: (e as Error)?.message ?? "AI could not start" });
    throw e;
  }
  onStatus?.({ ready: true, faces: 0, delegate: models.delegate });

  const last: Partial<Record<AiEventType, number>> = {};
  const emit = (type: AiEventType, meta: Record<string, unknown>) => {
    const now = Date.now();
    if (now - (last[type] ?? 0) < COOLDOWN_MS[type]) return;
    last[type] = now;
    onEvent({ type, meta });
  };

  // Streak counters (in seconds of consecutive samples) and the resting head pose.
  let noFace = 0, many = 0, away = 0, tick = 0, lastTs = 0;
  const poseSamples: { yaw: number; pitch: number }[] = [];
  let rest: { yaw: number; pitch: number } | null = null;
  const objHits: { phone: boolean; book: boolean; people: boolean }[] = [];

  const faceTimer = window.setInterval(() => {
    if (!video.videoWidth || video.readyState < 2) return;
    let ts = performance.now();
    if (ts <= lastTs) ts = lastTs + 1;
    lastTs = ts;
    tick++;
    try {
      const r = models.face.detectForVideo(video, ts);
      const n = r.faceLandmarks?.length ?? 0;
      onStatus?.({ ready: true, faces: n, delegate: models.delegate });
      noFace = n === 0 ? noFace + 1 : 0;
      many = n > 1 ? many + 1 : 0;
      if (noFace === 6) emit("no_face", { seconds: noFace });
      if (many === 2) emit("multiple_faces", { faces: n });
      if (n === 1) {
        const pose = headPose(r.facialTransformationMatrixes?.[0] as { data: number[] } | undefined);
        if (pose) {
          if (!rest) {
            poseSamples.push(pose);
            if (poseSamples.length >= 10) rest = { yaw: median(poseSamples.map((p) => p.yaw)), pitch: median(poseSamples.map((p) => p.pitch)) };
          } else {
            const dy = Math.abs(pose.yaw - rest.yaw), dp = Math.abs(pose.pitch - rest.pitch);
            away = dy > 35 || dp > 35 ? away + 1 : 0;
            if (away === 5) emit("gaze_away", { yaw: Math.round(pose.yaw - rest.yaw), pitch: Math.round(pose.pitch - rest.pitch), seconds: away });
          }
        }
      } else away = 0;

      if (tick % 3 === 0) {
        const o = models.objects.detectForVideo(video, ts + 0.5);
        const cats = (o.detections ?? []).flatMap((d) => d.categories ?? []);
        const hit = {
          phone: cats.some((c) => c.categoryName === "cell phone" && c.score >= 0.45),
          book: cats.some((c) => c.categoryName === "book" && c.score >= 0.5),
          people: cats.filter((c) => c.categoryName === "person" && c.score >= 0.6).length >= 2,
        };
        objHits.push(hit);
        if (objHits.length > 3) objHits.shift();
        const twice = (k: keyof typeof hit) => objHits.filter((h) => h[k]).length >= 2;
        if (twice("phone")) emit("phone_detected", { score: Math.max(0, ...cats.filter((c) => c.categoryName === "cell phone").map((c) => c.score)) });
        if (twice("book")) emit("object_detected", { object: "book", score: Math.max(0, ...cats.filter((c) => c.categoryName === "book").map((c) => c.score)) });
        if (twice("people")) emit("multiple_faces", { via: "person", people: cats.filter((c) => c.categoryName === "person").length });
      }
    } catch {
      /* a dropped frame is not an event */
    }
  }, 1000);

  // Microphone: voice-like energy well above the room's own noise floor, sustained.
  let audioCtx: AudioContext | null = null;
  let audioTimer = 0;
  const track = camera.getAudioTracks()[0];
  if (track) {
    try {
      audioCtx = new AudioContext();
      const src = audioCtx.createMediaStreamSource(new MediaStream([track]));
      const band = audioCtx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 1000; // speech band (~300–3400 Hz)
      band.Q.value = 0.7;
      const an = audioCtx.createAnalyser();
      an.fftSize = 2048;
      src.connect(band).connect(an);
      const buf = new Float32Array(an.fftSize);
      const levels: number[] = [];
      let loud = 0;
      audioTimer = window.setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const x of buf) sum += x * x;
        const db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-9);
        levels.push(db);
        if (levels.length > 150) levels.shift(); // last 30 s
        const floor = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.1)] ?? db;
        loud = levels.length > 25 && db > floor + 18 && db > -50 ? loud + 1 : Math.max(0, loud - 1);
        if (loud >= 8) { // ~1.6 s of talking
          emit("audio_detected", { db: Math.round(db), floor: Math.round(floor) });
          loud = 0;
        }
      }, 200);
    } catch {
      audioCtx = null;
    }
  }

  return {
    stop() {
      window.clearInterval(faceTimer);
      window.clearInterval(audioTimer);
      audioCtx?.close().catch(() => {});
      video.srcObject = null;
    },
    snapshot: (width = 480) => grabFrame(video, width, 0.6),
  };
}
