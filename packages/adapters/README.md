# @ssu/adapters

Integration adapters for the SSU ODL LMS. Pure ESM TypeScript, no build step (`exports` points at `src/index.ts`; `apps/web` transpiles it).

```ts
import { adapters, getAdapter, getMockLog, notify } from "@ssu/adapters";

const order = await adapters.payment.createOrder({ invoiceId, amount: 15000, studentId });
const log = getMockLog(); // last 200 events the mocks "sent" (OTPs, emails, SMS, ...)
```

`adapters.<name>` is a lazy singleton: nothing reads env vars or validates credentials until an adapter is first used. Every adapter has a `mock` implementation (the default) that makes the whole flow work with no credentials and records what it did via `mockLog`. Set `ADAPTER_MOCK_QUIET=1` to stop mocks printing to the console.

Helpers: `getAdapter(name)`, `resetAdapters()` (tests), `adapterStatus()` (admin integrations page), `notify.renderTemplate(tpl, vars)` (`{{key}}` substitution) and `notify.sendMulti({channels, to, subject, body, sms?})` (fans out to email + SMS; push is a `queued` no-op).

## Env vars per adapter

| Adapter | Selector (values) | Real-implementation env vars |
| --- | --- | --- |
| `payment` | `ADAPTER_PAYMENT` = `mock` \| `razorpay` | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| `sms` | `ADAPTER_SMS` = `mock` \| `msg91` | `MSG91_AUTH_KEY`, `MSG91_SENDER_ID` (default `SSUODL`), `MSG91_TEMPLATE_ID` |
| `email` | `ADAPTER_EMAIL` = `mock` \| `resend` | `RESEND_API_KEY`, `EMAIL_FROM` |
| `video` | `ADAPTER_VIDEO` = `mock` \| `bunny` \| `cloudflare` | Bunny: `BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY`, `BUNNY_STREAM_CDN_HOST`. Cloudflare: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`, `CLOUDFLARE_STREAM_CUSTOMER_CODE` |
| `videoBackup` | `ADAPTER_VIDEO_BACKUP` = `mock` \| `youtube` \| `vimeo` | YouTube: `YOUTUBE_OAUTH_TOKEN` (channel access token; `YOUTUBE_API_KEY` is read-only and not enough to upload). Vimeo: `VIMEO_ACCESS_TOKEN` |
| `proctoring` | `ADAPTER_PROCTORING` = `mock` \| `mettl` | `METTL_API_KEY`, `METTL_SECRET`, `METTL_API_BASE` (optional) |
| `turnitin` | `ADAPTER_TURNITIN` = `mock` \| `turnitin` | `TURNITIN_API_URL`, `TURNITIN_API_KEY` |
| `identity` | `ADAPTER_IDENTITY` = `mock` \| `digilocker` | `DIGILOCKER_CLIENT_ID`, `DIGILOCKER_CLIENT_SECRET`, `DIGILOCKER_REDIRECT_URI` (default `<NEXT_PUBLIC_APP_URL>/api/identity/callback`), `DIGILOCKER_BASE_URL` (optional), `APP_ENCRYPTION_KEY` (salt for the opaque token) |
| `meetings` | `ADAPTER_MEETINGS` = `mock` \| `graph` | `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_SERVICE_ACCOUNT_UPN` |
| `workspace` | `ADAPTER_WORKSPACE` = `mock` \| `google` | `GOOGLE_WORKSPACE_ADMIN_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_JSON` (key file JSON or base64 of it), `NEXT_PUBLIC_STUDENT_EMAIL_DOMAIN` |
| `erp` | `ADAPTER_ERP` = `mock` \| `http` | `ERP_BASE_URL`, `ERP_API_KEY` |
| `scorm` | not env-driven | - |

Shared: `NEXT_PUBLIC_APP_URL` (mock upload targets, DigiLocker redirect).

## Mock behaviour cheat-sheet

- Payment: order ids `order_mock_<ts>`, checkout at `/student/fees/mock-checkout?order=<id>`; webhooks are signed with HMAC-SHA256 and secret `mock` (`signMockWebhook`, `buildMockWebhookBody` help the mock checkout page).
- Email: prints a readable block (with any OTP detected) and records to the mock log.
- Video: returns public sample streams (Mux HLS, w3schools MP4); backup mock behaves like YouTube (`SAMPLE_YOUTUBE_ID`).
- Proctoring: in-memory sessions; `simulateFlags(sessionRef, n)` creates a weighted mix including eye-tracking `gaze_away`; identity check passes for most photos (score 0.62..0.99, pass >= 0.7).
- Turnitin: score = `5 + fnv1a(submissionId) % 41` (5..45); report `/faculty/turnitin/mock/<id>`, `pending` for the first 3 s.
- Identity: OTP is always `123456`; token is `idv_<sha256>`; the Aadhaar number is never requested, returned or stored.
- Meetings: join url `https://teams.microsoft.com/l/meetup-join/mock/<id>`; attendance synthesised from `participants` (or a default list), recording url is a OneDrive-style link.
- Workspace: email `<enrolment-slug>@srisriuniversity.edu.in`, 12-char temp password.
- ERP: rows go to the mock log; `importFees()` echoes fee rows for students exported so far.

See `docs/ASSUMPTIONS.md` for the full list.
