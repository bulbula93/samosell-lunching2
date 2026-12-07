-- Listing attributes clean-up — DRY RUN (read only).
--
-- Purpose: show which existing listings carry brand / colour / city values that
-- are not on the standard lists introduced for the listing forms
-- (lib/marketplace-options.ts LISTING_COLORS, GEORGIA_CITIES; brands table +
-- lib/popular-brands.ts CURATED_BRAND_NAMES). Nothing is changed.
--
-- Sizes are NOT guessed from text. Rows such as brand "BISENZIO SIZE: M / L"
-- are only listed so a person can decide what to do with them.
--
-- Run in the Supabase SQL editor (or psql). The transaction is READ ONLY, so
-- any accidental write would fail.

begin transaction read only;

-- 1) Brand rows that look like attributes (size/colour text) rather than brands.
select
  b.id as brand_id,
  b.name as brand_name,
  b.is_active,
  count(l.id) filter (where l.status = 'active') as active_listings,
  count(l.id) as all_listings,
  'review: deactivate brand and set listings to the real brand (manual)' as suggestion
from public.brands b
left join public.listings l on l.brand_id = b.id
where b.name ~* '(:|\msize\M|ზომა)'
group by b.id, b.name, b.is_active
order by all_listings desc;

-- 2) Listings using those brands, with the size column state (no size guessing).
select
  l.public_id,
  l.slug,
  l.status,
  b.name as brand_name,
  l.size_id is not null as has_structured_size,
  l.color,
  l.city
from public.listings l
join public.brands b on b.id = l.brand_id
where b.name ~* '(:|\msize\M|ზომა)'
order by l.created_at desc;

-- 3) Colour values not on the standard list, with an automatic suggestion only
--    when the difference is case/whitespace (safe merge). Everything else is
--    left for manual review.
with standard(color) as (
  values ('შავი'), ('თეთრი'), ('ნაცრისფერი'), ('ბეჟი'), ('კრემისფერი'), ('ყავისფერი'),
         ('წითელი'), ('ბორდო'), ('ვარდისფერი'), ('ფორთოხლისფერი'), ('ყვითელი'), ('მწვანე'),
         ('ზეთისხილისფერი'), ('ცისფერი'), ('ლურჯი'), ('მუქი ლურჯი'), ('იასამნისფერი'),
         ('ოქროსფერი'), ('ვერცხლისფერი'), ('ჭრელი')
)
select
  l.color as stored_color,
  count(*) filter (where l.status = 'active') as active_listings,
  count(*) as all_listings,
  s.color as safe_merge_to
from public.listings l
left join standard s
  on lower(regexp_replace(btrim(s.color), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(l.color), '\s+', ' ', 'g'))
where nullif(btrim(l.color), '') is not null
  and l.color not in (select color from standard)
group by l.color, s.color
order by all_listings desc, stored_color;

-- 4) City values not on GEORGIA_CITIES.
with standard(city) as (
  values ('თბილისი'), ('ბათუმი'), ('ქუთაისი'), ('რუსთავი'), ('გორი'), ('ზუგდიდი'), ('ფოთი'),
         ('თელავი'), ('ახალციხე'), ('ოზურგეთი'), ('მარნეული'), ('მცხეთა'), ('ქობულეთი'),
         ('ბორჯომი'), ('ხაშური'), ('სამტრედია'), ('სენაკი'), ('ზესტაფონი'), ('გარდაბანი'),
         ('ბოლნისი'), ('ჭიათურა'), ('წყალტუბო'), ('ამბროლაური'), ('ყვარელი'), ('ლაგოდეხი'),
         ('დუშეთი'), ('კასპი'), ('ახალქალაქი'), ('ნინოწმინდა')
)
select
  l.city as stored_city,
  count(*) filter (where l.status = 'active') as active_listings,
  count(*) as all_listings,
  s.city as safe_merge_to
from public.listings l
left join standard s
  on lower(regexp_replace(btrim(s.city), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(l.city), '\s+', ' ', 'g'))
where nullif(btrim(l.city), '') is not null
  and l.city not in (select city from standard)
group by l.city, s.city
order by all_listings desc, stored_city;

rollback;
