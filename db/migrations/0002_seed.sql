-- Výchozí obsah, který jde v administraci upravit: dvě zóny se stoly a otevírací doba.
-- Rozestavění stolů a doba jsou ZÁMĚRNĚ jen startovní (vymyšlené) – majitel je přepíše.

insert into zones (name, sort_order) values ('Kavárna', 1), ('Zahrádka', 2);

insert into cafe_tables (zone_id, label, capacity, shape, x, y)
select z.id, t.label, t.capacity, t.shape, t.x, t.y
from zones z
join (values
  ('Kavárna', '1', 2, 'round', 14, 28),
  ('Kavárna', '2', 2, 'round', 14, 64),
  ('Kavárna', '3', 4, 'square', 38, 26),
  ('Kavárna', '4', 4, 'square', 38, 64),
  ('Kavárna', '5', 6, 'rect', 68, 26),
  ('Kavárna', '6', 8, 'rect', 68, 64),
  ('Zahrádka', 'Z1', 2, 'round', 18, 30),
  ('Zahrádka', 'Z2', 2, 'round', 18, 66),
  ('Zahrádka', 'Z3', 4, 'square', 50, 30),
  ('Zahrádka', 'Z4', 6, 'rect', 50, 66)
) as t(zone_name, label, capacity, shape, x, y) on t.zone_name = z.name;

-- Po–Pá 9:00–20:00, So–Ne 8:00–22:00; online rezervace na časy 9:00–16:30.
insert into opening_hours (weekday, closed, open_min, close_min, web_from_min, web_to_min) values
  (1, false, 540, 1200, 540, 990),
  (2, false, 540, 1200, 540, 990),
  (3, false, 540, 1200, 540, 990),
  (4, false, 540, 1200, 540, 990),
  (5, false, 540, 1200, 540, 990),
  (6, false, 480, 1320, 540, 990),
  (7, false, 480, 1320, 540, 990);
