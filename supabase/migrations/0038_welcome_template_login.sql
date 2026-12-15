-- The welcome message names the sign-in page explicitly (login ID + password from the admissions portal).
update public.notification_templates
  set body = 'Dear {{name}}, welcome! Your enrolment ID is {{enrolment_id}}. Sign in at /login (Student tab) with your login ID {{email}} and the password from the admissions portal, or use Forgot password on that page.'
  where key = 'welcome';
