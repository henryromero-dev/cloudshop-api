-- Reference data in Spanish, with a wider list of colors and sizes.
-- Upsert by code: existing rows only get their name (and size order) translated, so their ids, the variants that
-- point to them and any hex already stored stay as they are. New codes are inserted. Nothing is deleted.
-- Keep in sync with `src/database/seed/seed-data.ts`.
INSERT INTO "colors" ("code", "name", "hex") VALUES
	('BLK', 'Negro', '#212529'),
	('WHT', 'Blanco', '#f5f5f5'),
	('GRY', 'Gris', '#9e9e9e'),
	('RED', 'Rojo', '#d62828'),
	('WIN', 'Vinotinto', '#722f37'),
	('PNK', 'Rosado', '#f48fb1'),
	('FUC', 'Fucsia', '#e6177e'),
	('PUR', 'Morado', '#6a1b9a'),
	('LIL', 'Lila', '#c9a7ff'),
	('BLU', 'Azul', '#1e63d0'),
	('NVY', 'Azul marino', '#1d3557'),
	('SKY', 'Celeste', '#81d4fa'),
	('GRN', 'Verde', '#2e7d32'),
	('OLV', 'Verde oliva', '#6b705c'),
	('YLW', 'Amarillo', '#ffd60a'),
	('ORG', 'Naranja', '#f77f00'),
	('BEI', 'Beige', '#d9c7a7'),
	('SND', 'Arena', '#e9c46a'),
	('BRN', 'Marrón', '#6d4c41'),
	('CRM', 'Crema', '#fff3d6'),
	('GLD', 'Dorado', '#c9a227'),
	('SLV', 'Plateado', '#c0c6cc'),
	('MUL', 'Multicolor', '#b0a8b9')
ON CONFLICT ("code") DO UPDATE SET "name" = EXCLUDED."name";
--> statement-breakpoint
INSERT INTO "sizes" ("code", "name", "sort_order") VALUES
	('XS', 'Extra pequeña', 0),
	('S', 'Pequeña', 1),
	('M', 'Mediana', 2),
	('L', 'Grande', 3),
	('XL', 'Extra grande', 4),
	('XXL', 'Doble extra grande', 5),
	('ÚNICA', 'Talla única', 6)
ON CONFLICT ("code") DO UPDATE SET "name" = EXCLUDED."name", "sort_order" = EXCLUDED."sort_order";
--> statement-breakpoint
INSERT INTO "genders" ("code", "name") VALUES
	('F', 'Mujer'),
	('M', 'Hombre')
ON CONFLICT ("code") DO UPDATE SET "name" = EXCLUDED."name";
