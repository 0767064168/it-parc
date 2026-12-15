'use strict';
const { query } = require('../config/db');

let stockColumnsEnsured = false;

async function ensureStockColumns() {
  if (stockColumnsEnsured) return;
  try {
    await query(`
      ALTER TABLE consommables
        ADD COLUMN IF NOT EXISTS stock_initial integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS stock_entree integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS stock_sortie integer NOT NULL DEFAULT 0
    `);
    await query(`
      UPDATE consommables
      SET stock_initial = quantite
      WHERE stock_initial = 0 AND stock_entree = 0 AND stock_sortie = 0 AND quantite > 0
    `);
    stockColumnsEnsured = true;
  } catch (_) {
    // Ignorer si la base ne supporte pas ADD COLUMN IF NOT EXISTS ou en environnement mocké
    stockColumnsEnsured = true;
  }
}

async function findAll({ search } = {}) {
  await ensureStockColumns();
  const params = [];
  let where = '';
  if (search) {
    where = 'WHERE nom LIKE ? OR categorie LIKE ?';
    const s = `%${search}%`;
    params.push(s, s);
  }

  return await query(`
    SELECT * FROM consommables
    ${where}
    ORDER BY nom
  `, params);
}

async function findById(id) {
  await ensureStockColumns();
  const [consommable] = await query('SELECT * FROM consommables WHERE id = ?', [id]);
  return consommable || null;
}

async function create(data) {
  await ensureStockColumns();
  const { nom, categorie, quantite, stock_initial, seuil_alerte, emplacement } = data;
  const initialQty = Math.max(0, parseInt(stock_initial ?? quantite ?? 0, 10) || 0);
  const result = await query(
    `INSERT INTO consommables (nom, categorie, stock_initial, stock_entree, stock_sortie, quantite, seuil_alerte, emplacement) 
     VALUES (?, ?, ?, 0, 0, ?, ?, ?)`,
    [nom, categorie, initialQty, initialQty, seuil_alerte ?? 5, emplacement]
  );
  return result.insertId;
}

async function update(id, data) {
  await ensureStockColumns();
  const fields = Object.keys(data).map(k => `${k} = ?`).join(', ');
  await query(`UPDATE consommables SET ${fields} WHERE id = ?`, [...Object.values(data), id]);
}

async function remove(id) {
  await query('DELETE FROM consommables WHERE id = ?', [id]);
}

async function adjustStock(id, diff) {
  await ensureStockColumns();
  if (diff > 0) {
    await query(
      'UPDATE consommables SET stock_entree = stock_entree + ?, quantite = quantite + ? WHERE id = ?',
      [diff, diff, id]
    );
  } else if (diff < 0) {
    const out = Math.abs(diff);
    await query(
      'UPDATE consommables SET stock_sortie = stock_sortie + ?, quantite = GREATEST(0, quantite - ?) WHERE id = ?',
      [out, out, id]
    );
  }
}

module.exports = { findAll, findById, create, update, remove, adjustStock };
