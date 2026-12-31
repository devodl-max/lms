"use client";
/**
 * Face match for the pre-exam identity check (in-app proctoring): the live photo is compared with the reference photo
 * on record (admission / profile photo) using face-api's 128-d face descriptors, in the browser.
 *
 * Score: distance 0.55 (the usual "same person" cut-off for this model) maps to 70 %, the pass mark shown to the
 * student; 0.42 or closer is 100 %. A failed match never blocks the exam: the student uploads a government ID and
 * the proctor decides.
 */
export type FaceMatch = { score: number; distance: number | null; referenceFound: boolean; facesInPhoto: number; facesInReference: number };

type FaceApi = typeof import("@vladmandic/face-api");
let apiPromise: Promise<FaceApi> | null = null;

function loadFaceApi(): Promise<FaceApi> {
  if (!apiPromise) {
    apiPromise = (async () => {
      const faceapi = await import("@vladmandic/face-api");
      const uri = "/proctoring/faceapi";
      await Promise.all([faceapi.nets.ssdMobilenetv1.loadFromUri(uri), faceapi.nets.faceLandmark68Net.loadFromUri(uri), faceapi.nets.faceRecognitionNet.loadFromUri(uri)]);
      return faceapi;
    })();
    apiPromise.catch(() => { apiPromise = null; });
  }
  return apiPromise;
}

/** Start downloading the face-match models early (pre-exam device step) so "Verify identity" answers quickly. */
export function preloadFaceMatch(): void {
  void loadFaceApi().catch(() => {});
}

const toImage = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Could not read the photo")); i.src = src; });

export const scoreFromDistance = (d: number) => Math.max(0, Math.min(1, (0.85 - d) / (0.3 / 0.7)));

export async function compareFaces(livePhoto: string, reference: string | null): Promise<FaceMatch> {
  const faceapi = await loadFaceApi();
  const opts = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 });
  const live = await faceapi.detectAllFaces(await toImage(livePhoto), opts).withFaceLandmarks().withFaceDescriptors();
  if (!reference) return { score: 0, distance: null, referenceFound: false, facesInPhoto: live.length, facesInReference: 0 };
  const ref = await faceapi.detectAllFaces(await toImage(reference), opts).withFaceLandmarks().withFaceDescriptors();
  if (live.length !== 1 || !ref.length) return { score: 0, distance: null, referenceFound: ref.length > 0, facesInPhoto: live.length, facesInReference: ref.length };
  // The reference may be a group or ID-style photo: use the largest face in it.
  const main = [...ref].sort((a, b) => b.detection.box.area - a.detection.box.area)[0]!;
  const distance = faceapi.euclideanDistance(live[0]!.descriptor, main.descriptor);
  return { score: scoreFromDistance(distance), distance: Math.round(distance * 1000) / 1000, referenceFound: true, facesInPhoto: 1, facesInReference: ref.length };
}
