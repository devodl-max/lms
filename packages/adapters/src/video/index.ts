import { adapterName } from "../env";
import { mockVideo, mockVideoBackup } from "./mock";
import { bunnyVideo, cloudflareVideo, vimeoVideo, youtubeVideo } from "./real";
import type { VideoAdapter } from "./types";

export * from "./types";
export {
  mockVideo,
  mockVideoBackup,
  SAMPLE_HLS,
  SAMPLE_MP4,
  SAMPLE_AUDIO,
  SAMPLE_THUMBNAIL,
  SAMPLE_YOUTUBE_ID,
} from "./mock";
export { bunnyVideo, cloudflareVideo, youtubeVideo, vimeoVideo } from "./real";

export function resolveVideo(): VideoAdapter {
  switch (adapterName("ADAPTER_VIDEO", ["mock", "bunny", "cloudflare"] as const, "mock")) {
    case "bunny":
      return bunnyVideo;
    case "cloudflare":
      return cloudflareVideo;
    default:
      return mockVideo;
  }
}

export function resolveVideoBackup(): VideoAdapter {
  switch (adapterName("ADAPTER_VIDEO_BACKUP", ["mock", "youtube", "vimeo"] as const, "mock")) {
    case "youtube":
      return youtubeVideo;
    case "vimeo":
      return vimeoVideo;
    default:
      return mockVideoBackup;
  }
}
