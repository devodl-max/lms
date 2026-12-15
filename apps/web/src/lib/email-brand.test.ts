import { describe, it, expect, vi, beforeEach } from "vitest";
import { brandEmail } from "@ssu/adapters";

describe("branded email layout (Stage 0)", () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SECRET_KEY = "test";
    process.env.NEXT_PUBLIC_APP_URL = "https://online.example.edu";
  });

  it("wraps plain text with the building header and the tagline from settings", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ value: "Best of East and West" }]), { headers: { "content-type": "application/json" } })));
    const out = await brandEmail({ to: "a@b.c", subject: "Hi", text: "Your code is 123456" });
    expect(out.html).toContain("https://online.example.edu/brand/ssu-iconic-building-wide-480.jpg");
    expect(out.html).toContain("Best of East and West");
    expect(out.html).toContain("Your code is 123456");
    expect(out.text).toContain("Best of East and West");
    expect(out.text).toContain("123456");
  });

  it("does not double-wrap, and escapes HTML in plain text", async () => {
    const once = await brandEmail({ to: "a@b.c", subject: "x", text: "<script>alert(1)</script>" });
    expect(once.html).not.toContain("<script>");
    const twice = await brandEmail(once);
    expect(twice.html).toBe(once.html);
  });
});
