import { fetchJson, optionalEnv, requireEnv } from "../env";
import type { PlaybackOptions, PlaybackUrls, PushResult, UploadTarget, VideoAdapter } from "./types";

/* ------------------------------------------------------------------ */
/* Bunny Stream (primary)                                              */
/* ------------------------------------------------------------------ */

function bunny() {
  const library = requireEnv("BUNNY_STREAM_LIBRARY_ID");
  const key = requireEnv("BUNNY_STREAM_API_KEY");
  const cdn = optionalEnv("BUNNY_STREAM_CDN_HOST", `vz-${library}.b-cdn.net`).replace(/^https?:\/\//, "");
  return { library, key, cdn, base: `https://video.bunnycdn.com/library/${library}` };
}

interface BunnyVideo {
  guid: string;
  status: number;
}

export const bunnyVideo: VideoAdapter = {
  name: "bunny",

  async createUploadTarget({ title }): Promise<UploadTarget> {
    const b = bunny();
    const v = await fetchJson<BunnyVideo>(`${b.base}/videos`, {
      method: "POST",
      headers: { AccessKey: b.key, "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
      label: "bunny createVideo",
    });
    return {
      uploadUrl: `${b.base}/videos/${v.guid}`,
      videoId: v.guid,
      headers: { AccessKey: b.key, "Content-Type": "application/octet-stream" },
      method: "PUT",
    };
  },

  async getPlaybackUrl(videoId: string, opts: PlaybackOptions = {}): Promise<PlaybackUrls> {
    const b = bunny();
    const urls: PlaybackUrls = {
      hls: `https://${b.cdn}/${videoId}/playlist.m3u8`,
      mp4: `https://${b.cdn}/${videoId}/play_480p.mp4`,
      embed: `https://iframe.mediadelivery.net/embed/${b.library}/${videoId}`,
      thumbnail: `https://${b.cdn}/${videoId}/thumbnail.jpg`,
    };
    // Bunny has no audio-only rendition; the lowest MP4 rendition is the best low-bandwidth option.
    if (opts.audioOnly) urls.mp4 = `https://${b.cdn}/${videoId}/play_240p.mp4`;
    return urls;
  },

  async pushFromUrl(sourceUrl: string, title: string): Promise<PushResult> {
    const b = bunny();
    const v = await fetchJson<{ id: string } & Partial<BunnyVideo>>(
      `${b.base}/videos/fetch?title=${encodeURIComponent(title)}`,
      {
        method: "POST",
        headers: { AccessKey: b.key, "Content-Type": "application/json" },
        body: JSON.stringify({ url: sourceUrl, title }),
        label: "bunny fetch",
      },
    );
    return { videoId: v.id ?? v.guid ?? "", status: "queued" };
  },
};

/* ------------------------------------------------------------------ */
/* Cloudflare Stream (primary alternative)                              */
/* ------------------------------------------------------------------ */

function cloudflare() {
  const account = requireEnv("CLOUDFLARE_ACCOUNT_ID");
  const token = requireEnv("CLOUDFLARE_STREAM_API_TOKEN");
  const customer = optionalEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE");
  return { account, token, customer, base: `https://api.cloudflare.com/client/v4/accounts/${account}/stream` };
}

interface CfResult<T> {
  success: boolean;
  result: T;
}

export const cloudflareVideo: VideoAdapter = {
  name: "cloudflare",

  async createUploadTarget({ title }): Promise<UploadTarget> {
    const cf = cloudflare();
    const r = await fetchJson<CfResult<{ uploadURL: string; uid: string }>>(`${cf.base}/direct_upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cf.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ maxDurationSeconds: 14400, meta: { name: title } }),
      label: "cloudflare direct_upload",
    });
    return { uploadUrl: r.result.uploadURL, videoId: r.result.uid, headers: {}, method: "POST" };
  },

  async getPlaybackUrl(videoId: string, opts: PlaybackOptions = {}): Promise<PlaybackUrls> {
    const cf = cloudflare();
    const host = cf.customer ? `https://customer-${cf.customer}.cloudflarestream.com` : "https://videodelivery.net";
    const urls: PlaybackUrls = {
      hls: `${host}/${videoId}/manifest/video.m3u8`,
      embed: `${host}/${videoId}/iframe`,
      thumbnail: `${host}/${videoId}/thumbnails/thumbnail.jpg`,
    };
    if (opts.audioOnly) urls.hls = `${host}/${videoId}/manifest/video.m3u8?clientBandwidthHint=0.1`;
    return urls;
  },

  async pushFromUrl(sourceUrl: string, title: string): Promise<PushResult> {
    const cf = cloudflare();
    const r = await fetchJson<CfResult<{ uid: string; readyToStream: boolean }>>(`${cf.base}/copy`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cf.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url: sourceUrl, meta: { name: title } }),
      label: "cloudflare copy",
    });
    return { videoId: r.result.uid, status: r.result.readyToStream ? "ready" : "processing" };
  },
};

/* ------------------------------------------------------------------ */
/* YouTube (backup) - unlisted uploads via Data API v3                  */
/* ------------------------------------------------------------------ */

export const youtubeVideo: VideoAdapter = {
  name: "youtube",

  async createUploadTarget({ title }): Promise<UploadTarget> {
    // Resumable upload needs an OAuth token for the channel; YOUTUBE_OAUTH_TOKEN must be a valid access token.
    const token = requireEnv("YOUTUBE_OAUTH_TOKEN");
    const res = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ snippet: { title }, status: { privacyStatus: "unlisted" } }),
      },
    );
    if (!res.ok) throw new Error(`[adapters] youtube resumable init failed: ${res.status}`);
    const uploadUrl = res.headers.get("location") ?? "";
    return { uploadUrl, videoId: "", headers: { Authorization: `Bearer ${token}` }, method: "PUT" };
  },

  async getPlaybackUrl(videoId: string): Promise<PlaybackUrls> {
    return {
      embed: `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`,
      thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
    };
  },

  async pushFromUrl(): Promise<PushResult> {
    throw new Error("[adapters] YouTube does not support server-side fetch from URL; download and upload via createUploadTarget.");
  },
};

/* ------------------------------------------------------------------ */
/* Vimeo (backup)                                                      */
/* ------------------------------------------------------------------ */

export const vimeoVideo: VideoAdapter = {
  name: "vimeo",

  async createUploadTarget({ title }): Promise<UploadTarget> {
    const token = requireEnv("VIMEO_ACCESS_TOKEN");
    const r = await fetchJson<{ uri: string; upload: { upload_link: string } }>("https://api.vimeo.com/me/videos", {
      method: "POST",
      headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", Accept: "application/vnd.vimeo.*+json;version=3.4" },
      body: JSON.stringify({ upload: { approach: "tus", size: 0 }, name: title, privacy: { view: "unlisted" } }),
      label: "vimeo createVideo",
    });
    return {
      uploadUrl: r.upload.upload_link,
      videoId: r.uri.split("/").pop() ?? "",
      headers: { "Tus-Resumable": "1.0.0", "Upload-Offset": "0", "Content-Type": "application/offset+octet-stream" },
      method: "PUT",
    };
  },

  async getPlaybackUrl(videoId: string): Promise<PlaybackUrls> {
    return {
      embed: `https://player.vimeo.com/video/${videoId}`,
      thumbnail: `https://vumbnail.com/${videoId}.jpg`,
    };
  },

  async pushFromUrl(sourceUrl: string, title: string): Promise<PushResult> {
    const token = requireEnv("VIMEO_ACCESS_TOKEN");
    const r = await fetchJson<{ uri: string }>("https://api.vimeo.com/me/videos", {
      method: "POST",
      headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ upload: { approach: "pull", link: sourceUrl }, name: title, privacy: { view: "unlisted" } }),
      label: "vimeo pull",
    });
    return { videoId: r.uri.split("/").pop() ?? "", status: "processing" };
  },
};
