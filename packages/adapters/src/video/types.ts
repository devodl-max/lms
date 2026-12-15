export type VideoProvider = "mock" | "bunny" | "cloudflare";
export type VideoBackupProvider = "mock" | "youtube" | "vimeo";

export interface UploadTarget {
  /** URL the browser/server should PUT/POST the file to. */
  uploadUrl: string;
  videoId: string;
  /** Headers the uploader must send (API keys, content type). */
  headers: Record<string, string>;
  /** HTTP method for the upload (PUT for Bunny, POST multipart for Cloudflare direct upload). */
  method?: "PUT" | "POST";
}

export interface PlaybackOptions {
  /** Prefer an audio-only rendition for low-bandwidth learners when the provider supports it. */
  audioOnly?: boolean;
}

export interface PlaybackUrls {
  hls?: string;
  mp4?: string;
  embed?: string;
  thumbnail?: string;
  /** Present when audioOnly was requested and the provider could satisfy it. */
  audio?: string;
}

export interface PushResult {
  videoId: string;
  status: "queued" | "processing" | "ready";
}

export interface VideoAdapter {
  readonly name: VideoProvider | VideoBackupProvider;
  createUploadTarget(input: { title: string }): Promise<UploadTarget>;
  getPlaybackUrl(videoId: string, opts?: PlaybackOptions): Promise<PlaybackUrls>;
  /** Ask the provider to fetch a file from a public URL (used to mirror primary -> backup). */
  pushFromUrl(sourceUrl: string, title: string): Promise<PushResult>;
}
