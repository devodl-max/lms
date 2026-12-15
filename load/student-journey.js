// k6 load test: SSU Online & Distance Learning Platform — student journey.
// Run with `pnpm load` (= `k6 run load/student-journey.js`).
// Env: BASE_URL, STUDENT_COOKIE or STUDENT_COOKIES (comma-separated pool),
//      VERIFY_TOKEN, PROFILE (smoke | load | stress).
// See docs/LOAD_TEST.md for the procedure and the results template.

import http from "k6/http";
import { check, sleep, group } from "k6";
import { Rate, Trend } from "k6/metrics";

const BASE_URL = (__ENV.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const VERIFY_TOKEN = __ENV.VERIFY_TOKEN || "demo-certificate-token";
const PROFILE = __ENV.PROFILE || "load";

const COOKIES = (__ENV.STUDENT_COOKIES || __ENV.STUDENT_COOKIE || "")
  .split(",")
  .map((c) => c.trim())
  .filter(Boolean);

const PROFILES = {
  smoke: [{ duration: "1m", target: 10 }],
  // One developer laptop serving the app (Stage 20 baseline); real capacity is measured on staging infrastructure.
  local: [
    { duration: "1m", target: 50 },
    { duration: "2m", target: 100 },
    { duration: "1m", target: 0 },
  ],
  load: [
    { duration: "2m", target: 500 },
    { duration: "5m", target: 2000 },
    { duration: "10m", target: 2000 },
    { duration: "2m", target: 0 },
  ],
  stress: [
    { duration: "5m", target: 2000 },
    { duration: "10m", target: 5000 },
    { duration: "5m", target: 5000 },
    { duration: "2m", target: 0 },
  ],
};

export const options = {
  stages: PROFILES[PROFILE] || PROFILES.load,
  thresholds: {
    http_req_duration: ["p(95)<800"],
    http_req_failed: ["rate<0.01"],
    "http_req_duration{page:health}": ["p(99)<500"],
    checks: ["rate>0.99"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
  userAgent: "ssu-odl-k6/1.0 (load test)",
};

const errorRate = new Rate("journey_errors");
const dashboardTrend = new Trend("dashboard_duration", true);

function cookieHeader() {
  if (COOKIES.length === 0) return null;
  return COOKIES[__VU % COOKIES.length];
}

function hit(path, tag, extra = {}) {
  const params = { tags: { page: tag }, headers: {} };
  if (extra.cookie) params.headers.Cookie = extra.cookie;
  const res = http.get(`${BASE_URL}${path}`, params);
  const ok = check(res, {
    [`${tag}: status 200`]: (r) => r.status === 200,
    [`${tag}: body not empty`]: (r) => r.body && r.body.length > 0,
    ...(extra.checks || {}),
  });
  errorRate.add(!ok);
  return res;
}

function think() {
  sleep(1 + Math.random() * 2);
}

export default function () {
  group("public pages", () => {
    hit("/", "home");
    think();
    hit("/login", "login", {
      checks: { "login: has sign-in form": (r) => /sign in/i.test(r.body) },
    });
    think();
    hit("/api/health", "health", {
      checks: {
        "health: json ok": (r) => {
          try {
            const j = r.json();
            return j && (j.status === "ok" || j.ok === true);
          } catch (_) {
            return false;
          }
        },
      },
    });
    think();
    hit("/help", "help");
    think();
    // Public certificate verification: a 200 with "not found" copy is still a valid render for an unknown token.
    hit(`/verify/${encodeURIComponent(VERIFY_TOKEN)}`, "verify");
    think();
  });

  const cookie = cookieHeader();
  if (cookie) {
    group("student dashboard", () => {
      const res = hit("/student", "dashboard", {
        cookie,
        checks: { "dashboard: not redirected to login": (r) => !/\/login/.test(r.url) },
      });
      dashboardTrend.add(res.timings.duration);
      think();
      hit("/student/subjects", "subjects", { cookie });
      think();
    });
  }
}

export function handleSummary(data) {
  const m = data.metrics;
  const pct = (metric, p) => (m[metric] && m[metric].values ? m[metric].values[p] : undefined);
  const lines = [
    "SSU ODL load test summary",
    `profile=${PROFILE} base=${BASE_URL} cookies=${COOKIES.length}`,
    `http_reqs=${m.http_reqs ? m.http_reqs.values.count : 0}`,
    `p50=${pct("http_req_duration", "med")} p95=${pct("http_req_duration", "p(95)")} p99=${pct("http_req_duration", "p(99)")}`,
    `failed_rate=${m.http_req_failed ? m.http_req_failed.values.rate : 0}`,
    `checks_rate=${m.checks ? m.checks.values.rate : 0}`,
  ];
  return { stdout: lines.join("\n") + "\n" };
}
