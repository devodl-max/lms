import { appUrl, mockId } from "../env";
import { mockLog } from "../mock-log";
import type { PlaybackOptions, PlaybackUrls, PushResult, UploadTarget, VideoAdapter } from "./types";

/** Public sample streams so the player works with no credentials. */
export const SAMPLE_HLS = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8";
export const SAMPLE_MP4 = "https://www.w3schools.com/html/mov_bbb.mp4";
export const SAMPLE_AUDIO = "https://www.w3schools.com/html/horse.mp3";
export const SAMPLE_THUMBNAIL = "https://image.mux.com/x36xhzz/thumbnail.jpg";
/** Big Buck Bunny on YouTube, used by the backup mock when no id is given. */
export const SAMPLE_YOUTUBE_ID = "aqz-KE-bpKQ";

const titles = new Map<string, string>();

export const mockVideo: VideoAdapter = {
  name: "mock",

  async createUploadTarget({ title }): Promise<UploadTarget> {
    const videoId = mockId("vid");
    titles.set(videoId, title);
    const uploadUrl = `${appUrl()}/api/mock/video-upload/${videoId}`;
    mockLog("video", "createUploadTarget", `${videoId} "${title}" -> ${uploadUrl}`, { videoId, title, uploadUrl });
    return { uploadUrl, videoId, headers: { "x-mock-video-id": videoId }, method: "PUT" };
  },

  async getPlaybackUrl(videoId: string, opts: PlaybackOptions = {}): Promise<PlaybackUrls> {
    const urls: PlaybackUrls = { hls: SAMPLE_HLS, mp4: SAMPLE_MP4, thumbnail: SAMPLE_THUMBNAIL };
    if (opts.audioOnly) urls.audio = SAMPLE_AUDIO;
    mockLog("video", "getPlaybackUrl", `${videoId}${opts.audioOnly ? " (audio-only)" : ""}`, urls);
    return urls;
  },

  async pushFromUrl(sourceUrl: string, title: string): Promise<PushResult> {
    const videoId = mockId("vid");
    titles.set(videoId, title);
    mockLog("video", "pushFromUrl", `${videoId} "${title}" from ${sourceUrl}`, { videoId, sourceUrl, title });
    return { videoId, status: "ready" };
  },
};

/** Backup mock: behaves like YouTube so the embed path of the player is exercised. */
export const mockVideoBackup: VideoAdapter = {
  name: "mock",

  async createUploadTarget({ title }): Promise<UploadTarget> {
    const videoId = SAMPLE_YOUTUBE_ID;
    mockLog("videoBackup", "createUploadTarget", `youtube-like id ${videoId} "${title}"`, { videoId, title });
    return { uploadUrl: `${appUrl()}/api/mock/video-upload/${videoId}`, videoId, headers: {}, method: "PUT" };
  },

  async getPlaybackUrl(videoId: string, opts: PlaybackOptions = {}): Promise<PlaybackUrls> {
    // Only real-looking YouTube ids are embeddable; anything else falls back to the sample.
    const id = /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : SAMPLE_YOUTUBE_ID;
    const urls: PlaybackUrls = {
      embed: `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1`,
      thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
      mp4: SAMPLE_MP4,
    };
    if (opts.audioOnly) urls.audio = SAMPLE_AUDIO;
    mockLog("videoBackup", "getPlaybackUrl", `${videoId} -> youtube ${id}`, urls);
    return urls;
  },

  async pushFromUrl(sourceUrl: string, title: string): Promise<PushResult> {
    mockLog("videoBackup", "pushFromUrl", `"${title}" from ${sourceUrl} -> youtube ${SAMPLE_YOUTUBE_ID}`, { sourceUrl, title });
    return { videoId: SAMPLE_YOUTUBE_ID, status: "ready" };
  },
};
