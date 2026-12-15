'use strict';
const ConsommableModel = require('../models/consommable.model');
const { success, error } = require('../utils/response');
const logger = require('../utils/logger');
const { query } = require('../config/db');
const { sendStockCritiqueAlert } = require('../services/email.service');

async function notifyLowStockEmail(item) {
  if (!item || item.quantite > item.seuil_alerte) return;
  try {
    const admins = await query("SELECT email FROM auth_users WHERE role IN ('admin', 'technicien') AND actif = 1 AND email IS NOT NULL");
    const adminEmails = admins.map(a => a.email).filter(Boolean);
    if (adminEmails.length > 0) {
      await sendStockCritiqueAlert({
        adminEmails,
        consommableNom: item.nom,
        quantite: item.quantite,
        seuil: item.seuil_alerte
      });
    }
  } catch (_) {}
}

async function list(req, res) {
  try {
    const { search } = req.query;
    const consommables = await ConsommableModel.findAll({ search });
    return success(res, consommables);
  } catch (err) {
    logger.error('Erreur list consommables:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

async function getOne(req, res) {
  try {
    const id = parseInt(req.params.id);
    const consommable = await ConsommableModel.findById(id);
    if (!consommable) return error(res, 'Consommable introuvable', 404);
    return success(res, consommable);
  } catch (err) {
    logger.error('Erreur getOne consommable:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

async function create(req, res) {
  try {
    const insertId = await ConsommableModel.create(req.body);
    const created = await ConsommableModel.findById(insertId);
    return success(res, created, 'Consommable créé avec succès', 201);
  } catch (err) {
    logger.error('Erreur create consommable:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

async function update(req, res) {
  try {
    const id = parseInt(req.params.id);
    const consommable = await ConsommableModel.findById(id);
    if (!consommable) return error(res, 'Consommable introuvable', 404);

    await ConsommableModel.update(id, req.body);
    const updated = await ConsommableModel.findById(id);
    notifyLowStockEmail(updated).catch(() => {});
    return success(res, updated, 'Consommable mis à jour avec succès');
  } catch (err) {
    logger.error('Erreur update consommable:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

async function remove(req, res) {
  try {
    const id = parseInt(req.params.id);
    const consommable = await ConsommableModel.findById(id);
    if (!consommable) return error(res, 'Consommable introuvable', 404);

    await ConsommableModel.remove(id);
    return success(res, null, 'Consommable supprimé avec succès');
  } catch (err) {
    logger.error('Erreur remove consommable:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

async function adjustStock(req, res) {
  try {
    const id = parseInt(req.params.id);
    const parsedDiff = parseInt(req.body.diff, 10); // e.g. -1 or +5
    if (Number.isNaN(parsedDiff) || parsedDiff === 0) {
      return error(res, 'Variation de stock invalide', 400);
    }

    const consommable = await ConsommableModel.findById(id);
    if (!consommable) return error(res, 'Consommable introuvable', 404);
    if (Number(consommable.quantite || 0) + parsedDiff < 0) {
      return error(res, 'Stock insuffisant pour cette sortie', 400);
    }

    await ConsommableModel.adjustStock(id, parsedDiff);
    const updated = await ConsommableModel.findById(id);

    // Si stock bas, envoyer une notification websocket + e-mail
    if (updated.quantite <= updated.seuil_alerte) {
      const io = req.app.get('io');
      if (io) {
        io.emit('low_stock_warning', { 
          message: `Stock critique pour ${updated.nom} : il reste seulement ${updated.quantite} unité(s).`,
          consommable: updated 
        });
      }
      notifyLowStockEmail(updated).catch(() => {});
    }

    return success(res, updated, 'Stock mis à jour avec succès');
  } catch (err) {
    logger.error('Erreur adjustStock:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

module.exports = { list, getOne, create, update, remove, adjustStock };
