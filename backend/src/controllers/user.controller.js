'use strict';
const UserModel = require('../models/user.model');
const { query } = require('../config/db');
const { success, error, paginated } = require('../utils/response');
const { getPagination } = require('../utils/pagination');
const logger = require('../utils/logger');
const bcrypt = require('bcryptjs');
const { invalidateUserTokens } = require('../middlewares/auth');

async function list(req, res) {
  try {
    const { page, limit } = getPagination(req.query);
    const { site, departement, search } = req.query;
    const { users, total } = await UserModel.findAll({ page, limit, site, departement, search });
    return paginated(res, users, total, page, limit);
  } catch (err) {
    logger.error('Erreur list users:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

async function getOne(req, res) {
  try {
    const user = await UserModel.findById(parseInt(req.params.id));
    if (!user) return error(res, 'Utilisateur introuvable', 404);
    return success(res, user);
  } catch (err) {
    return error(res, 'Erreur serveur', 500);
  }
}

async function create(req, res) {
  try {
    const userId = await UserModel.create(req.body);
    // Créer compte auth si fourni
    if (req.body.username && req.body.password) {
      const hash = await bcrypt.hash(req.body.password, 12);
      await query(
        'INSERT INTO auth_users (username, password_hash, role, nom, prenom, email) VALUES (?, ?, ?, ?, ?, ?)',
        [req.body.username, hash, req.body.role || 'lecteur', req.body.nom, req.body.prenom, req.body.email || null]
      );
    }
    const created = await UserModel.findById(userId);
    return success(res, created, 'Utilisateur créé', 201);
  } catch (err) {
    logger.error('Erreur create user:', err);
    if (err.code === '23505') return error(res, 'Email ou username déjà utilisé', 409);
    return error(res, 'Erreur serveur', 500);
  }
}

async function update(req, res) {
  try {
    const id = parseInt(req.params.id);
    const existing = await UserModel.findById(id);
    if (!existing) return error(res, 'Utilisateur introuvable', 404);
    await UserModel.update(id, req.body);
    const updated = await UserModel.findById(id);
    return success(res, updated, 'Utilisateur mis à jour');
  } catch (err) {
    return error(res, 'Erreur serveur', 500);
  }
}

// Liste des comptes auth (admin seulement)
async function listAuthUsers(req, res) {
  try {
    const users = await query('SELECT id, username, role, nom, prenom, email, actif, created_at FROM auth_users ORDER BY created_at DESC');
    return success(res, users);
  } catch (err) {
    return error(res, 'Erreur serveur', 500);
  }
}

async function updateAuthUser(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await query('SELECT id, username, role, nom, prenom, email, actif FROM auth_users WHERE id = ?', [id]);
    if (!existing.length) return error(res, 'Compte introuvable', 404);

    const current = existing[0];
    const username = req.body.username !== undefined ? String(req.body.username).trim() : current.username;
    const role = req.body.role !== undefined ? req.body.role : current.role;
    const nom = req.body.nom !== undefined ? String(req.body.nom).trim() : current.nom;
    const prenom = req.body.prenom !== undefined ? String(req.body.prenom).trim() : current.prenom;
    const email = req.body.email !== undefined ? (req.body.email ? String(req.body.email).trim() : null) : current.email;
    const actif = req.body.actif !== undefined ? (req.body.actif ? 1 : 0) : current.actif;

    const fields = ['username = ?', 'role = ?', 'nom = ?', 'prenom = ?', 'email = ?', 'actif = ?'];
    const params = [username, role, nom, prenom, email, actif];

    const rawPassword = typeof req.body.password === 'string' ? req.body.password.trim() : '';
    if (rawPassword) {
      const hash = await bcrypt.hash(rawPassword, 12);
      fields.push('password_hash = ?');
      params.push(hash);
    }

    params.push(id);
    await query(`UPDATE auth_users SET ${fields.join(', ')} WHERE id = ?`, params);

    if (rawPassword || actif === 0) {
      invalidateUserTokens(id);
    }

    const updated = await query('SELECT id, username, role, nom, prenom, email, actif, created_at FROM auth_users WHERE id = ?', [id]);
    return success(res, updated[0], 'Compte mis à jour avec succès');
  } catch (err) {
    logger.error('Erreur updateAuthUser:', err);
    if (err.code === '23505' || (err.message && err.message.includes('unique'))) {
      return error(res, 'Cet identifiant ou email est déjà utilisé', 409);
    }
    return error(res, 'Erreur lors de la mise à jour du compte', 500);
  }
}

async function deleteAuthUser(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (req.user && id === req.user.id) {
      return error(res, 'Impossible de supprimer votre propre compte connecté.', 400);
    }
    const existing = await query('SELECT id FROM auth_users WHERE id = ?', [id]);
    if (!existing.length) return error(res, 'Compte introuvable', 404);

    await query('DELETE FROM auth_users WHERE id = ?', [id]);
    invalidateUserTokens(id);
    return success(res, null, 'Compte supprimé avec succès');
  } catch (err) {
    logger.error('Erreur deleteAuthUser:', err);
    if (err.code === '23503') {
      return error(res, 'Impossible de supprimer ce compte car il possède des tickets ou journaux liés. Désactivez-le plutôt.', 409);
    }
    return error(res, 'Erreur lors de la suppression du compte', 500);
  }
}

async function toggleAuthUser(req, res) {
  try {
    const { id } = req.params;
    const users = await query('SELECT actif FROM auth_users WHERE id = ?', [id]);
    if (!users.length) return error(res, 'Compte introuvable', 404);
    const newActif = users[0].actif ? 0 : 1;
    await query('UPDATE auth_users SET actif = ? WHERE id = ?', [newActif, id]);
    return success(res, { actif: newActif }, newActif ? 'Compte activé' : 'Compte désactivé');
  } catch (err) {
    return error(res, 'Erreur serveur', 500);
  }
}

async function remove(req, res) {
  try {
    const id = parseInt(req.params.id);
    const existing = await UserModel.findById(id);
    if (!existing) return error(res, 'Utilisateur introuvable', 404);
    
    await UserModel.remove(id);
    return success(res, null, 'Utilisateur supprimé avec succès');
  } catch (err) {
    logger.error('Erreur remove user:', err);
    if (err.code === '23503') {
      return error(res, 'Impossible de supprimer cet utilisateur car il a des affectations ou des éléments liés.', 409);
    }
    return error(res, 'Erreur lors de la suppression de l\'utilisateur', 500);
  }
}

async function listTechnicians(req, res) {
  try {
    const techs = await query(
      "SELECT id, username, nom, prenom, role FROM auth_users WHERE role IN ('admin', 'technicien') AND actif = 1 ORDER BY nom, prenom"
    );
    return success(res, techs);
  } catch (err) {
    logger.error('Erreur listTechnicians:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

module.exports = { list, getOne, create, update, remove, listAuthUsers, listTechnicians, toggleAuthUser, updateAuthUser, deleteAuthUser };
