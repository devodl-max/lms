"use client";
/**
 * Full-screen sharing for in-app proctoring. The stream is kept at module level so it survives the client-side move
 * from the pre-exam checks to the exam room (same page load). After a reload the room asks for it again.
 */
let screen: MediaStream | null = null;

export function currentScreen(): MediaStream | null {
  return screen && screen.getVideoTracks().some((t) => t.readyState === "live") ? screen : null;
}

/** Ask for the entire screen; rejects a window or tab share. Must be called from a click. */
export async function requestScreenShare(): Promise<{ ok: true; stream: MediaStream } | { ok: false; error: string }> {
  if (!navigator.mediaDevices?.getDisplayMedia) return { ok: false, error: "This browser cannot share the screen. Use the latest Chrome or Edge on a laptop or desktop." };
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "monitor", frameRate: 2 } as MediaTrackConstraints, audio: false, ...({ monitorTypeSurfaces: "include", selfBrowserSurface: "exclude", surfaceSwitching: "exclude" } as object) });
    const track = s.getVideoTracks()[0];
    const surface = (track?.getSettings() as MediaTrackSettings & { displaySurface?: string }).displaySurface;
    if (surface && surface !== "monitor") {
      s.getTracks().forEach((t) => t.stop());
      return { ok: false, error: "Please choose “Entire screen”, not a window or a tab." };
    }
    screen?.getTracks().forEach((t) => t.stop());
    screen = s;
    return { ok: true, stream: s };
  } catch (e) {
    const name = (e as Error)?.name;
    return { ok: false, error: name === "NotAllowedError" ? "Screen sharing was not allowed. It is required for this exam." : (e as Error)?.message ?? "Could not share the screen" };
  }
}

export function stopScreenShare() {
  screen?.getTracks().forEach((t) => t.stop());
  screen = null;
}

/** True when the browser reports more than one monitor (Chrome/Edge: screen.isExtended). */
export function hasExtendedDisplay(): boolean {
  return Boolean((window.screen as Screen & { isExtended?: boolean }).isExtended);
}

/** Laptop/desktop Chromium (Chrome, Edge) check: phones, tablets and other browsers are not allowed. */
export function deviceCheck(): { mobile: boolean; chromium: boolean; label: string } {
  const ua = navigator.userAgent;
  const uad = (navigator as Navigator & { userAgentData?: { mobile?: boolean; brands?: { brand: string }[] } }).userAgentData;
  const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const mobile = Boolean(uad?.mobile) || /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua) || iPadOS;
  const brands = (uad?.brands ?? []).map((b) => b.brand);
  const chromium = brands.some((b) => /Chrom|Edge/i.test(b)) || (/Chrome\//.test(ua) && !/Firefox|FxiOS/.test(ua));
  const label = brands.find((b) => /Edge/i.test(b)) ? "Microsoft Edge" : brands.find((b) => /Google Chrome/i.test(b)) ? "Google Chrome" : chromium ? "Chromium-based browser" : "Unsupported browser";
  return { mobile, chromium, label };
}
