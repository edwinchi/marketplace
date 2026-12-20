-- Nursery and primary classes under Books > Textbooks (owner, 2026-12-20), next to the secondary
-- classes from 20260101011900 (English subsystem) and 20260101012000 (French subsystem), for the
-- meetlearn primary book list. English subsystem: Nursery 1-2, Class 1-6. French subsystem:
-- Maternelle 1re/2e année, SIL, CP, CE1, CE2, CM1, CM2. Negative sort orders put them before
-- Form 1 / 6e, in school order. Class names are the school system's own names, so they read the
-- same in every language. Safe to run more than once.

with parent as (select id from categories where stable_key = 'books-textbooks'),
classes(stable_key, sort_order) as (values
  ('books-textbooks-nursery-1', -32),
  ('books-textbooks-nursery-2', -31),
  ('books-textbooks-class-1', -30),
  ('books-textbooks-class-2', -29),
  ('books-textbooks-class-3', -28),
  ('books-textbooks-class-4', -27),
  ('books-textbooks-class-5', -26),
  ('books-textbooks-class-6', -25),
  ('books-textbooks-maternelle-1', -16),
  ('books-textbooks-maternelle-2', -15),
  ('books-textbooks-sil', -14),
  ('books-textbooks-cp', -13),
  ('books-textbooks-ce1', -12),
  ('books-textbooks-ce2', -11),
  ('books-textbooks-cm1', -10),
  ('books-textbooks-cm2', -9)
)
insert into categories (parent_id, stable_key, level, sort_order)
select parent.id, classes.stable_key, 3, classes.sort_order
from parent cross join classes
on conflict (stable_key) do update set parent_id = excluded.parent_id, sort_order = excluded.sort_order;

insert into category_translations (category_id, language_code, name, slug)
select c.id, l.code, v.name, v.stable_key
from (values
  ('books-textbooks-nursery-1', 'Nursery 1'),
  ('books-textbooks-nursery-2', 'Nursery 2'),
  ('books-textbooks-class-1', 'Class 1'),
  ('books-textbooks-class-2', 'Class 2'),
  ('books-textbooks-class-3', 'Class 3'),
  ('books-textbooks-class-4', 'Class 4'),
  ('books-textbooks-class-5', 'Class 5'),
  ('books-textbooks-class-6', 'Class 6'),
  ('books-textbooks-maternelle-1', 'Maternelle 1re année'),
  ('books-textbooks-maternelle-2', 'Maternelle 2e année'),
  ('books-textbooks-sil', 'SIL'),
  ('books-textbooks-cp', 'CP'),
  ('books-textbooks-ce1', 'CE1'),
  ('books-textbooks-ce2', 'CE2'),
  ('books-textbooks-cm1', 'CM1'),
  ('books-textbooks-cm2', 'CM2')
) as v(stable_key, name)
join categories c on c.stable_key = v.stable_key
cross join (select code from languages where code in ('en', 'nl', 'fr', 'ar', 'zh')) l
on conflict (category_id, language_code) do update set name = excluded.name;
