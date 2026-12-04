// ============================================
// server.js — Point d'entrée de l'application
// Gestionnaire de Parc IT — Backend Express
// ============================================
'use strict';

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const logger = require('./src/utils/logger');
const { testConnection } = require('./src/config/db');
const { getJwtSecret } = require('./src/config/auth');
const { isTokenRevoked } = require('./src/middlewares/auth');

// --- Routes ---
const authRoutes = require('./src/routes/auth.routes');
const assetRoutes = require('./src/routes/asset.routes');
const dashboardRoutes = require('./src/routes/dashboard.routes');
const affectationRoutes = require('./src/routes/affectation.routes');
const userRoutes = require('./src/routes/user.routes');
const importExportRoutes = require('./src/routes/importexport.routes');
const ticketRoutes = require('./src/routes/ticket.routes');
const licenceRoutes = require('./src/routes/licence.routes');
const consommableRoutes = require('./src/routes/consommable.routes');
const maintenanceRoutes = require('./src/routes/maintenance.routes');
const wikiRoutes = require('./src/routes/wiki.routes');
const searchRoutes = require('./src/routes/search.routes');
const publicTicketRoutes = require('./src/routes/public_ticket.routes');
const auditRoutes = require('./src/routes/audit.routes');
const logsRoutes = require('./src/routes/logs.routes');
const settingsRoutes = require('./src/routes/settings.routes');
const equipmentRequestRoutes = require('./src/routes/equipment_request.routes');

const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { query } = require('./src/config/db');

const app = express();
const PORT = process.env.PORT || 3000;
const isDev = process.env.NODE_ENV === 'development';

// ── Origines CORS autorisées (partagées entre Express et Socket.IO) ───────────
const defaultAllowed = [
  'http://localhost:3000',
  'http://localhost:8080',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
  'https://parc-it.vercel.app',
];
const envOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim()).filter(Boolean)
  : [];
const allowedOrigins = Array.from(new Set([...defaultAllowed, ...envOrigins]));

function checkCorsOrigin(origin, callback) {
  if (!origin) return callback(null, true);
  if (allowedOrigins.includes(origin)) return callback(null, true);
  if (isDev && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return callback(null, true);
  }
  return callback(null, false);
}

// Create HTTP server for WebSocket
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: checkCorsOrigin,
    methods: ['GET', 'POST'],
    credentials: true,
  }
});
app.set('io', io);
global.io = io;

if (typeof io.use === 'function') {
  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization || '';
      const token = socket.handshake.auth?.token
        || (authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null);

      if (!token) {
        return next(new Error('Authentification WebSocket requise'));
      }

      const decoded = jwt.verify(token, getJwtSecret());
      if (isTokenRevoked(token, decoded)) {
        return next(new Error('Session WebSocket révoquée'));
      }
      const users = await query(
        'SELECT id, username, role, actif FROM auth_users WHERE id = ? LIMIT 1',
        [decoded.id]
      );
      if (!users.length || !users[0].actif) {
        return next(new Error('Compte invalide ou désactivé'));
      }

      socket.user = users[0];
      return next();
    } catch (_) {
      return next(new Error('Token WebSocket invalide'));
    }
  });
}

io.on('connection', (socket) => {
  if (!socket.user?.id) {
    socket.disconnect(true);
    return;
  }
  socket.join(`user_${socket.user.id}`);
  logger.info(`🔌 Client Socket.io authentifié connecté: ${socket.id} (user_${socket.user.id})`);

  socket.on('join', () => {
    // Rejoint uniquement le salon de l'utilisateur authentifié
    socket.join(`user_${socket.user.id}`);
  });

  socket.on('disconnect', () => {
    logger.info(`🔌 Client Socket.io déconnecté: ${socket.id}`);
  });
});

// ── Créer les dossiers nécessaires (skip sur Vercel — filesystem en lecture seule)
const isVercel = !!process.env.VERCEL;
const uploadDir = isVercel ? '/tmp/uploads' : (process.env.UPLOAD_DIR || './uploads');
const logDir = isVercel ? '/tmp/logs' : (process.env.LOG_DIR || './logs');
try {
  [uploadDir, logDir].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  });
} catch (_) {
  // Vercel : filesystem en lecture seule, on ignore l'erreur
}

// ── Sécurité ─────────────────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// ── CORS ─────────────────────────────────────────────────────────────────────
app.use(cors({
  origin: checkCorsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));


// ── Rate Limiting ─────────────────────────────────────────────────────────────
const isTest = process.env.NODE_ENV === 'test';
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: isDev ? 100000 : (parseInt(process.env.RATE_LIMIT_MAX) || 100),
  skip: () => isDev || isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Trop de requêtes. Réessayez dans quelques minutes.' },
});
app.use('/api/', limiter);

// Rate limit strict pour l'authentification
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 10,
  skipSuccessfulRequests: true,
  skip: () => isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.' },
});
app.use('/api/auth/login', authLimiter);

// ── Parsers ───────────────────────────────────────────────────────────────────
app.use(compression());
const jsonBodyLimitMb = Math.min(50, Math.max(1, parseInt(process.env.JSON_BODY_LIMIT_MB, 10) || 10));
app.use(express.json({ limit: `${jsonBodyLimitMb}mb` }));
app.use(express.urlencoded({ extended: true, limit: `${jsonBodyLimitMb}mb` }));

// ── Logging HTTP ──────────────────────────────────────────────────────────────
app.use(morgan('combined', {
  stream: { write: (msg) => logger.http(msg.trim()) }
}));

// ── Redirection locale vers le serveur Web ────────────────────────────────────
app.get('/', (req, res) => {
  res.redirect('http://localhost:8080');
});

// ── Normalisation d'URL (compatibilité Vercel Serverless) ─────────────────────
app.use((req, res, next) => {
  if (!req.url.startsWith('/api') && !req.url.startsWith('/uploads') && !req.url.startsWith('/public') && !req.url.startsWith('/ticket') && !req.url.startsWith('/qr')) {
    req.url = '/api' + (req.url.startsWith('/') ? req.url : '/' + req.url);
  }
  next();
});

// ── Routes API ────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/affectations', affectationRoutes);
app.use('/api/users', userRoutes);
app.use('/api/import-export', importExportRoutes);
app.use('/api/importexport', importExportRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/licences', licenceRoutes);
app.use('/api/consommables', consommableRoutes);
app.use('/api/maintenances', maintenanceRoutes);
app.use('/api/wiki', wikiRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/audits', auditRoutes);
app.use('/api/logs', logsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/equipment-requests', equipmentRequestRoutes);
app.use('/api/public', publicTicketRoutes);
app.use('/uploads/avatars', express.static(path.join(__dirname, 'uploads', 'avatars')));
app.use('/public', express.static(path.join(__dirname, 'public')));

// ── Formulaire public de soumission de tickets ────────────────────────────────
app.get('/ticket', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'public-ticket.html'));
});

// ── Affiche QR code imprimable ────────────────────────────────────────────────
app.get('/qr-ticket', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'qr-ticket.html'));
});

// ── Image QR code directe ─────────────────────────────────────────────────────
app.get('/qr_ticket.png', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'qr_ticket.png'));
});

// ── Santé du serveur ──────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  try {
    await testConnection();
    res.json({
      success: true,
      status: 'OK',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      environment: process.env.NODE_ENV,
    });
  } catch (err) {
    logger.error('Erreur de santé DB:', err);
    res.status(503).json({ success: false, status: 'DB_ERROR', error: 'Base de données indisponible' });
  }
});

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route non trouvée: ${req.method} ${req.originalUrl}` });
});

// ── Gestionnaire d'erreurs global ─────────────────────────────────────────────
app.use((err, req, res, next) => {
  logger.error(`${err.message} — ${req.method} ${req.originalUrl}`, { stack: err.stack });
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    success: false,
    message: process.env.NODE_ENV === 'production' ? 'Erreur interne du serveur' : err.message,
  });
});

// ── Démarrage ─────────────────────────────────────────────────────────────────
async function start() {
  try {
    getJwtSecret();
    await testConnection();
    logger.info('✅ Connexion Supabase PostgreSQL établie');
    server.listen(PORT, '0.0.0.0', () => {
      logger.info(`🚀 Serveur démarré sur http://0.0.0.0:${PORT}`);
      logger.info(`📡 Environnement: ${process.env.NODE_ENV}`);
      logger.info(`🌐 CORS autorisé pour: ${allowedOrigins.join(', ')}`);
    });
  } catch (err) {
    logger.error(`❌ Impossible de démarrer le serveur: ${err.message}`);
    process.exit(1);
  }
}

// ── Démarrage (uniquement en local, pas sur Vercel) ───────────────────────────
if (require.main === module) {
  start();
}

module.exports = app;
