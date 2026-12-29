-- Undoes 20270119120000_delete_account.sql. Deploy an app with DELETE_ACCOUNT off first. Accounts already deleted do not come back.
DO $$ BEGIN
  IF to_regclass('public.account_file_removals') IS NOT NULL AND EXISTS (SELECT 1 FROM public.account_file_removals) THEN
    RAISE EXCEPTION 'Photos of deleted accounts are still waiting to be removed. Remove them first.';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.delete_account(uuid);
DROP FUNCTION IF EXISTS public.account_deletion_check(uuid);
DROP TABLE IF EXISTS public.account_file_removals;
