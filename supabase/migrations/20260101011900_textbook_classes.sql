-- Classes under Books > Textbooks, so the official Cameroon secondary textbook list (MINESEC
-- 2024/2025, English subsystem) can be browsed by class: Form 1 to Form 5, then Lower & Upper
-- Sixth. Class names are the school system's own names, so they read the same in every language.
-- Safe to run more than once.

with parent as (select id from categories where stable_key = 'books-textbooks'),
classes(stable_key, sort_order, name) as (values
  ('books-textbooks-form-1', 1, 'Form 1'),
  ('books-textbooks-form-2', 2, 'Form 2'),
  ('books-textbooks-form-3', 3, 'Form 3'),
  ('books-textbooks-form-4', 4, 'Form 4'),
  ('books-textbooks-form-5', 5, 'Form 5'),
  ('books-textbooks-sixth-form', 6, 'Lower & Upper Sixth')
)
insert into categories (parent_id, stable_key, level, sort_order)
select parent.id, classes.stable_key, 3, classes.sort_order
from parent cross join classes
on conflict (stable_key) do update set parent_id = excluded.parent_id, sort_order = excluded.sort_order;

insert into category_translations (category_id, language_code, name, slug)
select c.id, l.code, v.name, v.stable_key
from (values
  ('books-textbooks-form-1', 'Form 1'),
  ('books-textbooks-form-2', 'Form 2'),
  ('books-textbooks-form-3', 'Form 3'),
  ('books-textbooks-form-4', 'Form 4'),
  ('books-textbooks-form-5', 'Form 5'),
  ('books-textbooks-sixth-form', 'Lower & Upper Sixth')
) as v(stable_key, name)
join categories c on c.stable_key = v.stable_key
cross join (select code from languages where code in ('en', 'nl', 'fr', 'ar', 'zh')) l
on conflict (category_id, language_code) do update set name = excluded.name;
