// ============================================
// src/middlewares/auth.js — Vérification JWT
// ============================================
'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { error } = require('../utils/response');
const logger = require('../utils/logger');
const { getJwtSecret } = require('../config/auth');
const { query } = require('../config/db');

// Révocation de jetons en mémoire (logout / changement de mot de passe)
const revokedTokenHashes = new Map(); // sha256(token) -> expiresAtMs
const userInvalidBefore = new Map();  // userId -> unixSeconds

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function cleanupRevokedTokens() {
  const now = Date.now();
  for (const [hash, expMs] of revokedTokenHashes.entries()) {
    if (expMs <= now) revokedTokenHashes.delete(hash);
  }
}

function revokeToken(token, expUnixSeconds) {
  if (!token) return;
  cleanupRevokedTokens();
  const expMs = expUnixSeconds ? expUnixSeconds * 1000 : Date.now() + 8 * 60 * 60 * 1000;
  revokedTokenHashes.set(hashToken(token), expMs);
}

function invalidateUserTokens(userId) {
  if (!userId) return;
  userInvalidBefore.set(Number(userId), Math.floor(Date.now() / 1000));
}

function isTokenRevoked(token, decoded) {
  cleanupRevokedTokens();
  if (revokedTokenHashes.has(hashToken(token))) return true;
  const minIat = userInvalidBefore.get(Number(decoded?.id));
  if (minIat && decoded?.iat && decoded.iat < minIat) return true;
  return false;
}

function extractToken(req) {
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.split(' ')[1];
    if (bearer) return bearer;
  }
  const cookieHeader = req.headers?.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';');
    for (const part of cookies) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      if (name === 'parc_it_token') {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
  }
  return null;
}

/**
 * Middleware d'authentification JWT
 * Vérifie le Bearer token ou le cookie HttpOnly parc_it_token
 */
const authenticate = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) {
      return error(res, 'Token d\'authentification manquant', 401);
    }

    const jwtSecret = getJwtSecret();
    const decoded = jwt.verify(token, jwtSecret);

    if (isTokenRevoked(token, decoded)) {
      return error(res, 'Session révoquée. Veuillez vous reconnecter.', 401);
    }

    const users = await query(
      'SELECT id, username, role, actif FROM auth_users WHERE id = ? LIMIT 1',
      [decoded.id]
    );
    if (!users.length) {
      return error(res, 'Compte introuvable', 401);
    }
    if (!users[0].actif) {
      return error(res, 'Compte désactivé', 403);
    }

    const currentUser = users[0];
    req.user = {
      id: currentUser.id,
      username: currentUser.username,
      role: currentUser.role,
      nom: decoded.nom,
    };

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return error(res, 'Session expirée. Veuillez vous reconnecter.', 401);
    }
    if (err.name === 'JsonWebTokenError') {
      return error(res, 'Token invalide', 401);
    }
    logger.error('Erreur auth middleware:', err);
    return error(res, 'Erreur d\'authentification', 500);
  }
};

/**
 * Middleware optionnel — n'échoue pas si pas de token
 * Utilisé pour les routes accessibles en lecture sans auth
 */
const optionalAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (token) {
      const jwtSecret = getJwtSecret();
      const decoded = jwt.verify(token, jwtSecret);
      if (!isTokenRevoked(token, decoded)) {
        const users = await query(
          'SELECT id, username, role, actif FROM auth_users WHERE id = ? LIMIT 1',
          [decoded.id]
        );
        if (users.length && users[0].actif) {
          req.user = { id: users[0].id, username: users[0].username, role: users[0].role };
        }
      }
    }
  } catch (_) {
    // Ignorer les erreurs de token en mode optionnel
  }
  next();
};

module.exports = { authenticate, optionalAuth, revokeToken, invalidateUserTokens, isTokenRevoked, extractToken };
