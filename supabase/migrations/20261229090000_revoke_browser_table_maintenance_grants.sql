-- Remove table-maintenance privileges that the browser roles never need.
--
-- anon and authenticated reach tables only through the Data API, which can
-- not issue TRUNCATE, CREATE TRIGGER or foreign-key REFERENCES. These
-- privileges were left over from the default grants on 13 public tables and
-- views (among them listings, profiles and favorites). They do nothing for
-- the site today, but would turn another flaw (for example an unsafe
-- SECURITY INVOKER function) into a way to wipe a whole table.
--
-- SELECT, INSERT, UPDATE and DELETE grants are not touched, so row-level
-- security keeps deciding what each user may read or change.
--
-- Checked before writing: no public function body uses TRUNCATE, CREATE
-- TRIGGER or REFERENCES, and the app code never truncates a table.

revoke truncate, references, trigger
  on all tables in schema public
  from anon, authenticated;

-- Tables created later by the migration role should not get them back.
alter default privileges in schema public
  revoke truncate, references, trigger on tables
  from anon, authenticated;
