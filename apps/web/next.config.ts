import type { NextConfig } from "next";
import { config as loadEnv } from "dotenv";
import path from "node:path";
import fs from "node:fs";

// Load the monorepo root .env so one file serves the app, scripts and seeds.
loadEnv({ path: path.join(process.cwd(), "../../.env") });

/**
 * Content-Security-Policy: a backstop if an XSS ever slips past escaping/sanitising. Inline scripts stay allowed
 * (Next.js boot + theme script); external scripts are limited to Razorpay checkout. Media/frames cover the video
 * player (HLS test stream, YouTube backup) and Teams/Google sign-in redirects are navigations, not frames.
 */
/**
 * In-browser proctoring AI: the MediaPipe runtime and the face-recognition models ship in node_modules and are copied
 * into public/proctoring on every build/dev start (they are gitignored there). The two MediaPipe detection models are
 * not on npm and are committed under public/proctoring/models. Everything is served from our own origin, so exams do
 * not depend on a public CDN.
 */
function copyProctoringAssets() {
  const pub = path.join(process.cwd(), "public", "proctoring");
  const jobs: [string, string, string[]][] = [
    [path.join(process.cwd(), "node_modules", "@mediapipe", "tasks-vision", "wasm"), path.join(pub, "wasm"), ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]],
    [path.join(process.cwd(), "node_modules", "@vladmandic", "face-api", "model"), path.join(pub, "faceapi"), [
      "ssd_mobilenetv1_model-weights_manifest.json", "ssd_mobilenetv1_model.bin",
      "face_landmark_68_model-weights_manifest.json", "face_landmark_68_model.bin",
      "face_recognition_model-weights_manifest.json", "face_recognition_model.bin",
    ]],
  ];
  for (const [from, to, files] of jobs) {
    fs.mkdirSync(to, { recursive: true });
    for (const f of files) {
      const src = path.join(from, f), dst = path.join(to, f);
      if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size) fs.copyFileSync(src, dst);
    }
  }
}
try { copyProctoringAssets(); } catch (e) { console.warn("[proctoring] could not copy AI assets:", (e as Error).message); }

const supabaseHost = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host; } catch { return "*.supabase.co"; } })();
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://${supabaseHost} https://img.youtube.com https://i.pravatar.cc https://lh3.googleusercontent.com https://srisriuniversity.edu.in`,
  `media-src 'self' blob: https://${supabaseHost} https://test-streams.mux.dev https://*.mux.com`,
  `connect-src 'self' https://${supabaseHost} wss://${supabaseHost} https://test-streams.mux.dev https://*.mux.com https://api.razorpay.com https://lumberjack.razorpay.com`,
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://api.razorpay.com https://checkout.razorpay.com",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://*.supabase.co",
  "frame-ancestors 'self'",
  // Only on HTTPS deployments: on plain-HTTP (local/demo) it would rewrite same-site redirects to https and break them.
  ...((process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://") ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  transpilePackages: ["@ssu/adapters", "@ssu/pdf"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.supabase.co" },
      { protocol: "https", hostname: "srisriuniversity.edu.in" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "img.youtube.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()" },
          { key: "Content-Security-Policy", value: CSP },
        ],
      },
    ];
  },
};

export default nextConfig;
