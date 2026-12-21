-- ─────────────────────────────────────────────────────────────────────────────
-- Make client and meeting files private. RUN ONLY AFTER the code that serves
-- signed URLs (commit "Close public endpoint leaks") is deployed to Vercel.
--
-- Until then the app hands out permanent public URLs; once the buckets are
-- private those URLs stop working, so the order matters:
--   1. deploy the new code   2. run this file
--
-- Why: client-files holds files marked "admin only" and meeting-files holds
-- meeting attachments. As public buckets, anyone with (or guessing) a file URL
-- could download them. After this, files are reachable only through the
-- one-hour signed links the portal and dashboard APIs return.
--
-- partner-logos and client-resources stay public on purpose (site assets).
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE storage.buckets SET public = false WHERE id IN ('client-files', 'meeting-files');

SELECT id, public FROM storage.buckets ORDER BY id;
