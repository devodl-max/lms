import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getBranding } from "@/lib/branding";

// Social preview: terracotta panel with name + tagline (from settings) and the iconic building.
export const alt = "Sri Sri University Online & Distance Learning";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 3600;

export default async function OpengraphImage() {
  const { tagline } = await getBranding();
  const building = await readFile(join(process.cwd(), "public", "brand", "ssu-iconic-building-540.jpg"));
  const src = `data:image/jpeg;base64,${building.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#6e2a20" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 64px", color: "#fbf6ee" }}>
          <div style={{ fontSize: 68, fontWeight: 700 }}>Sri Sri University</div>
          <div style={{ fontSize: 40, marginTop: 12 }}>Online &amp; Distance Learning</div>
          <div style={{ width: 120, height: 5, background: "#d99a3e", marginTop: 28 }} />
          <div style={{ fontSize: 40, marginTop: 28, color: "#f7dfb3", fontStyle: "italic" }}>{tagline}</div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={445} height={630} style={{ objectFit: "cover" }} alt="" />
      </div>
    ),
    { ...size },
  );
}
