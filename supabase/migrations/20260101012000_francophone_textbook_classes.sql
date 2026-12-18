-- Francophone classes under Books > Textbooks, next to the English-subsystem classes from
-- 20260101011900: 6e to 3e, then Seconde, Première and Terminale. Class names are the school
-- system's own names, so they read the same in every language. Safe to run more than once.

with parent as (select id from categories where stable_key = 'books-textbooks'),
classes(stable_key, sort_order) as (values
  ('books-textbooks-6e', 7),
  ('books-textbooks-5e', 8),
  ('books-textbooks-4e', 9),
  ('books-textbooks-3e', 10),
  ('books-textbooks-seconde', 11),
  ('books-textbooks-premiere', 12),
  ('books-textbooks-terminale', 13)
)
insert into categories (parent_id, stable_key, level, sort_order)
select parent.id, classes.stable_key, 3, classes.sort_order
from parent cross join classes
on conflict (stable_key) do update set parent_id = excluded.parent_id, sort_order = excluded.sort_order;

insert into category_translations (category_id, language_code, name, slug)
select c.id, l.code, v.name, v.stable_key
from (values
  ('books-textbooks-6e', '6e'),
  ('books-textbooks-5e', '5e'),
  ('books-textbooks-4e', '4e'),
  ('books-textbooks-3e', '3e'),
  ('books-textbooks-seconde', 'Seconde'),
  ('books-textbooks-premiere', 'Première'),
  ('books-textbooks-terminale', 'Terminale')
) as v(stable_key, name)
join categories c on c.stable_key = v.stable_key
cross join (select code from languages where code in ('en', 'nl', 'fr', 'ar', 'zh')) l
on conflict (category_id, language_code) do update set name = excluded.name;
