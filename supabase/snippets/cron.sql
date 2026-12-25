-- Background work for a deployed app: calls /api/cron/jobs every minute.
-- Run this once in the Supabase SQL editor, with your own two values.
-- It closes calls nobody came back to, writes missing notes, retries failed jobs
-- and deletes uploads that were never used.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://your-app.example', 'lernbuddy_app_url');
select vault.create_secret('the CRON_SECRET of your deployment', 'lernbuddy_cron_secret');

select cron.schedule('lernbuddy-jobs', '* * * * *', $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'lernbuddy_app_url') || '/api/cron/jobs',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'lernbuddy_cron_secret')
    ),
    timeout_milliseconds := 60000
  );
$$);

-- Did it work? Look at the last answers, status_code should be 200:
--   select created, status_code, content from net._http_response order by created desc limit 5;
-- To change a value:
--   select vault.update_secret((select id from vault.secrets where name = 'lernbuddy_app_url'), 'https://new-address.example');
-- To stop it:
--   select cron.unschedule('lernbuddy-jobs');
