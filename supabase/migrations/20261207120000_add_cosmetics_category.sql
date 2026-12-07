-- Cosmetics: a separate catalog section next to perfume.
-- Data only. No column or view changes: the cosmetics type (lipstick / mascara /
-- foundation) is stored in listings.material, exactly like perfume concentration,
-- and is validated server-side in app/dashboard/listings/form-actions.ts.
-- Idempotent; safe to re-run. Rollback: update public.categories set is_active = false where slug = 'cosmetics';
insert into public.categories (name, slug, navigation_label, sort_order, is_active)
values ('კოსმეტიკა', 'cosmetics', 'კოსმეტიკა', 85, true)
on conflict (slug) do update
set
  name = excluded.name,
  navigation_label = excluded.navigation_label,
  sort_order = excluded.sort_order,
  is_active = true;
