import { describe, it, expect } from "vitest";
import { applyPrefs, type NotificationChannel } from "./jobs/notify-core";

const all = () => new Set<NotificationChannel>(["dashboard", "email", "sms"]);

describe("notification preferences", () => {
  it("drops opted-out channels for non-essential messages", () => {
    expect([...applyPrefs("class_reminder", all(), { email: false, sms: false })]).toEqual(["dashboard"]);
    expect([...applyPrefs("deadline_reminder", all(), { sms: false })]).toEqual(["dashboard", "email"]);
  });
  it("always delivers essential messages", () => {
    for (const k of ["fee_due", "result_published", "class_cancelled", "exam_terminated"]) expect([...applyPrefs(k, all(), { email: false, sms: false })]).toEqual(["dashboard", "email", "sms"]);
  });
  it("defaults to everything when no preference is stored", () => {
    expect([...applyPrefs("class_reminder", all(), null)]).toEqual(["dashboard", "email", "sms"]);
  });
});
