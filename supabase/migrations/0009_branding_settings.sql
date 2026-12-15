-- SSU ODL LMS — 0009: single source for the tagline and editable public content (Stage 0 branding).
-- The tagline is read everywhere from platform_settings.tagline; founder content from content_founder.
-- The seed loads content_founder from docs/content/founder.md only when it is missing, so admin edits survive.
insert into public.platform_settings(key, value) values
  ('tagline', '"Best of East and West"')
on conflict (key) do nothing;

-- Keep the branding blob in step with the new palette (terracotta primary, sand secondary, dusk-blue accent).
update public.platform_settings
   set value = value || '{"primary":"#9A3B2E","secondary":"#EADBC4","accent":"#24456F","logo":"/brand/ssu-logo.png","hero":"/brand/ssu-iconic-building.webp"}'::jsonb
 where key = 'branding';
