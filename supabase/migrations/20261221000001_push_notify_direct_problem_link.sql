-- =============================================================================
-- 20261221000001_push_notify_direct_problem_link.sql
-- Route train-offline Web Push clicks straight to the affected train's log
-- modal (/ro-trains?tab=overview&plant=...&train=...&log=1) instead of /alerts.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.fn_notify_train_offline_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url text;
  v_key text;
  v_train_label text;
  v_plant_name text;
  v_message text;
  v_target_url text;
BEGIN
  IF NEW.status <> 'Offline' THEN
    RETURN NEW;
  END IF;

  IF to_regproc('net.http_post') IS NULL THEN
    RAISE WARNING 'push-notify: pg_net not installed — skipping push notification';
    RETURN NEW;
  END IF;

  v_url := current_setting('app.supabase_url', true);
  v_key := current_setting('app.supabase_service_role_key', true);
  IF v_url IS NULL OR v_url = '' OR v_key IS NULL OR v_key = '' THEN
    RAISE WARNING 'push-notify: app.supabase_url / app.supabase_service_role_key not set — skipping push notification';
    RETURN NEW;
  END IF;

  SELECT 'Train ' || t.train_number::text || COALESCE(' — ' || t.name, '')
    INTO v_train_label
    FROM public.ro_trains t
   WHERE t.id = NEW.train_id;

  SELECT p.name INTO v_plant_name
    FROM public.plants p
   WHERE p.id = NEW.plant_id;

  v_message :=
    COALESCE(v_train_label, 'A train') || ' at ' || COALESCE(v_plant_name, 'your plant') ||
    ' was marked Offline at ' ||
    to_char(COALESCE(NEW.confirmed_at, now()), 'DD Mon YYYY HH24:MI') || '.' ||
    CASE
      WHEN NEW.reason IS NOT NULL AND NEW.reason <> '' THEN ' Reason: ' || NEW.reason || '.'
      ELSE ''
    END;

  v_target_url :=
    './ro-trains?tab=overview&plant=' || NEW.plant_id::text ||
    '&train=' || NEW.train_id::text || '&log=1';

  BEGIN
    PERFORM net.http_post(
      url := v_url || '/functions/v1/send-push-notification',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || v_key,
        'Content-Type', 'application/json'
      ),
      body := jsonb_build_object(
        'plant_id', NEW.plant_id,
        'title',    'RO ' || COALESCE(v_train_label, 'Train') || ' Offline',
        'message',  v_message,
        'severity', 'critical',
        'url',      v_target_url,
        'tag',      replace(NEW.train_id::text, '-', '')
      )
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'push-notify: http_post failed (%) — push skipped', SQLERRM;
  END;

  RETURN NEW;
END;
$$;
