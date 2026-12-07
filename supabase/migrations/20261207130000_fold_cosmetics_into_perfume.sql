-- Cosmetics are part of perfumery (category "perfume"); the type lives in
-- listings.material. Hide the short-lived separate "cosmetics" category from the
-- header and the listing form. The row is kept (not deleted) and only hidden when
-- no listing uses it. Idempotent.
update public.categories c
set is_active = false
where c.slug = 'cosmetics'
  and c.is_active
  and not exists (select 1 from public.listings l where l.category_id = c.id);
