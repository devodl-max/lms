-- SSU ODL LMS — 0013: enrolment welcome with login instructions + mentor introduction (Stage 4 review).
insert into public.notification_templates(key, subject, body, sms, channels) values
 ('welcome',
  'Welcome to SSU Online – your enrolment ID {{enrolment_id}}',
  E'Dear {{name}},\n\nWelcome to Sri Sri University Online! Your enrolment is complete.\n\n• Enrolment ID: {{enrolment_id}}\n• Programme: {{program}} ({{batch}})\n• University email: {{email}}\n• Your mentor: {{mentor}}\n\nHow to sign in: open {{login_url}} and choose "Continue with Google" using your university email. Until your university mailbox is active you can sign in with a one-time code sent to {{personal_email}}.\n\nYour student ID card is ready in the portal under Fees & Receipts. Start with the Help page for a 5-minute tour of how learning, live classes and exams work.',
  'SSU: Welcome! Enrolment ID {{enrolment_id}}. Sign in at {{login_url}}',
  '{dashboard,email,sms}'),
 ('mentor_new_learner',
  'New learner assigned – {{student}}',
  E'{{student}} ({{enrolment_id}}, {{program}} {{batch}}) has been assigned to you. You now mentor {{load}} learners. Say hello in the first week.',
  null,
  '{dashboard,email}')
on conflict (key) do update set subject = excluded.subject, body = excluded.body, sms = excluded.sms, channels = excluded.channels, updated_at = now();
