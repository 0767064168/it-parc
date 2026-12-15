-- Ajout du suivi de stock (initial, entrées, sorties) sur les consommables
ALTER TABLE consommables
  ADD COLUMN IF NOT EXISTS stock_initial integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stock_entree integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stock_sortie integer NOT NULL DEFAULT 0;

UPDATE consommables
SET stock_initial = quantite
WHERE stock_initial = 0 AND stock_entree = 0 AND stock_sortie = 0 AND quantite > 0;
