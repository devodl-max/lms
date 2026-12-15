import { describe, it, expect } from "vitest";
import { sanitizeAnswerHtml } from "./types";

describe("sanitizeAnswerHtml (learner answers shown to evaluators)", () => {
  it("keeps basic formatting", () => {
    expect(sanitizeAnswerHtml("<p>Planning is <b>forward</b>-looking.<br/>See <ul><li>MBO</li></ul></p>")).toBe("<p>Planning is <b>forward</b>-looking.<br>See <ul><li>MBO</li></ul></p>");
    expect(sanitizeAnswerHtml("Fish &amp; chips&nbsp;5 &lt; 6")).toBe("Fish &amp; chips&nbsp;5 &lt; 6");
  });
  it.each([
    ["unquoted handler", "<b onclick=alert(1)>x</b>"],
    ["quoted handler", '<span onmouseover="alert(1)">x</span>'],
    ["image onerror", "<img src=x onerror=alert(1)>"],
    ["script block", "<script>alert(1)</script>"],
    ["reassembled tag", "<scr<b>ipt>alert(1)</scr</b>ipt>"],
    ["svg", "<svg onload=alert(1)>"],
    ["link", '<a href="javascript:alert(1)">x</a>'],
    ["style attribute", '<div style="background:url(javascript:alert(1))">x</div>'],
  ])("neutralises %s", (_, payload) => {
    const out = sanitizeAnswerHtml(payload);
    expect(out).not.toMatch(/<[a-z]+[^>]*\s[a-z-]+=/i); // no attributes survive
    expect(out).not.toMatch(/<(script|img|svg|a|iframe)\b/i); // no dangerous elements
  });
});
