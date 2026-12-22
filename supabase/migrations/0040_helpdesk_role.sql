-- Helpdesk staff sign in with their own role (task 24). Enum values must be committed before they are used.
alter type public.user_role add value if not exists 'helpdesk';
