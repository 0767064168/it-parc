// ============================================
// src/controllers/affectation.controller.js
// ============================================
'use strict';

let PDFDocument;
try {
  PDFDocument = require('pdfkit');
} catch (e) {
  // pdfkit loaded lazily or fallback
}

const fs = require('fs');
const path = require('path');
const { query, transaction } = require('../config/db');
const { success, error, paginated } = require('../utils/response');
const { getPagination } = require('../utils/pagination');
const logger = require('../utils/logger');
const { sendAffectationNotification } = require('../services/email.service');

async function list(req, res) {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { asset_id, user_id, actif, site, departement, search } = req.query;
    const conditions = [];
    const params = [];

    if (asset_id) { conditions.push('af.asset_id = ?'); params.push(parseInt(asset_id)); }
    if (user_id)  { conditions.push('af.user_id = ?');  params.push(parseInt(user_id)); }
    if (actif !== undefined) { conditions.push('af.actif = ?'); params.push(actif === 'true' ? 1 : 0); }
    if (site) { conditions.push('(u.site ILIKE ? OR a.site ILIKE ?)'); params.push(`%${site}%`, `%${site}%`); }
    if (departement) { conditions.push('(u.departement ILIKE ? OR a.departement ILIKE ?)'); params.push(`%${departement}%`, `%${departement}%`); }
    if (search) {
      conditions.push('(a.`Nom Machine` ILIKE ? OR a.serial_number ILIKE ? OR u.nom ILIKE ? OR u.prenom ILIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

    const [{ total }] = await query(`
      SELECT COUNT(*) as total
      FROM affectations af
      JOIN assets a ON a.id = af.asset_id
      JOIN utilisateurs u ON u.id = af.user_id
      ${where}
    `, params);
    const affectations = await query(`
      SELECT af.*,
        a.\`Nom Machine\` as asset_tag, a.marque, a.modele, a.type, a.statut,
        CONCAT(u.prenom, ' ', u.nom) as utilisateur_nom,
        u.nom as user_nom, u.prenom as user_prenom,
        u.departement, u.site, u.email, u.telephone
      FROM affectations af
      JOIN assets a ON a.id = af.asset_id
      JOIN utilisateurs u ON u.id = af.user_id
      ${where}
      ORDER BY af.date_attribution DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), offset]);

    const enriched = affectations.map(af => ({
      ...af,
      asset: {
        asset_tag: af.asset_tag,
        marque: af.marque,
        modele: af.modele,
        type: af.type,
        statut: af.statut
      },
      user: {
        nom: af.user_nom || af.utilisateur_nom,
        prenom: af.user_prenom || '',
        departement: af.departement,
        site: af.site,
        email: af.email,
        telephone: af.telephone
      }
    }));

    return paginated(res, enriched, total, page, limit);
  } catch (err) {
    logger.error('Erreur list affectations:', err);
    return error(res, 'Erreur serveur', 500);
  }
}

async function create(req, res) {
  try {
    const { asset_id, user_id, date_attribution, motif, nom, prenom, departement, site, ancien_utilisateur } = req.body;

    let finalUserId = user_id;
    const finalDate = date_attribution || new Date().toISOString().split('T')[0];
    const finalMotif = ancien_utilisateur
      ? (motif ? `${motif} | Ancien utilisateur: ${ancien_utilisateur}` : `Ancien utilisateur: ${ancien_utilisateur}`)
      : motif;

    await transaction(async (conn) => {
      if (!finalUserId && nom && prenom) {
        // Créer l'utilisateur à la volée avec département et site
        const [userResult] = await conn.execute(
          'INSERT INTO utilisateurs (nom, prenom, departement, site) VALUES (?, ?, ?, ?)',
          [nom.trim(), prenom.trim(), departement ? departement.trim() : null, site ? site.trim() : null]
        );
        finalUserId = userResult.insertId;
      } else if (finalUserId && (departement || site)) {
        // Mettre à jour site ou département de l'utilisateur si renseigné
        await conn.execute(
          'UPDATE utilisateurs SET departement = COALESCE(?, departement), site = COALESCE(?, site) WHERE id = ?',
          [departement ? departement.trim() : null, site ? site.trim() : null, finalUserId]
        );
      }

      if (!finalUserId) {
        throw new Error('Veuillez sélectionner un utilisateur ou saisir les informations d\'un nouvel utilisateur.');
      }

      // Clôturer l'affectation active précédente pour cet asset
      await conn.execute(
        'UPDATE affectations SET actif = 0, date_retrait = ? WHERE asset_id = ? AND actif = 1',
        [finalDate, asset_id]
      );

      // Créer la nouvelle affectation
      await conn.execute(
        'INSERT INTO affectations (asset_id, user_id, date_attribution, motif, actif) VALUES (?, ?, ?, ?, 1)',
        [asset_id, finalUserId, finalDate, finalMotif]
      );

      // Mettre à jour le statut, site et département de l'asset
      await conn.execute(
        'UPDATE assets SET statut = "en_service", departement = COALESCE(?, departement), site = COALESCE(?, site), updated_at = NOW() WHERE id = ?',
        [departement ? departement.trim() : null, site ? site.trim() : null, asset_id]
      );
    });

    await query(
      'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, 'AFFECTATION_CREATE', 'asset', asset_id, JSON.stringify({ user_id: finalUserId, motif: finalMotif })]
    );

    // Envoi de notification e-mail au collaborateur (non bloquant)
    try {
      const [uInfo] = await query('SELECT email, nom, prenom FROM utilisateurs WHERE id = ?', [finalUserId]);
      const [aInfo] = await query('SELECT `Nom Machine` as asset_tag, marque, modele, serial_number FROM assets WHERE id = ?', [asset_id]);
      if (uInfo?.email && aInfo) {
        sendAffectationNotification({
          userEmail: uInfo.email,
          userName: `${uInfo.prenom || ''} ${uInfo.nom || ''}`.trim(),
          assetTag: aInfo.asset_tag || `#${asset_id}`,
          marque: aInfo.marque,
          modele: aInfo.modele,
          serialNumber: aInfo.serial_number,
          dateAttribution: finalDate
        }).catch(() => {});
      }
    } catch (_) {}

    return success(res, null, 'Affectation enregistrée avec succès', 201);
  } catch (err) {
    logger.error('Erreur create affectation:', err);
    return error(res, err.message || 'Erreur lors de l\'affectation', 500);
  }
}

async function retrait(req, res) {
  try {
    const { id, affectation_id, asset_id, motif = 'Restitution matériel', nouveau_statut = 'en_stock' } = req.body;
    const targetAffId = parseInt(id || affectation_id || (req.params ? req.params.id : 0)) || null;

    let resolvedAssetId = asset_id ? parseInt(asset_id) : null;
    if (!resolvedAssetId && targetAffId) {
      const rows = await query('SELECT asset_id FROM affectations WHERE id = ?', [targetAffId]);
      if (rows && rows.length > 0) {
        resolvedAssetId = rows[0].asset_id;
      }
    }

    if (!resolvedAssetId) {
      return error(res, 'ID d\'équipement ou d\'affectation requis', 400);
    }

    await transaction(async (conn) => {
      if (targetAffId) {
        await conn.execute(
          'UPDATE affectations SET actif = 0, date_retrait = NOW(), motif = ? WHERE id = ?',
          [motif, targetAffId]
        );
      } else {
        await conn.execute(
          'UPDATE affectations SET actif = 0, date_retrait = NOW(), motif = ? WHERE asset_id = ? AND actif = 1',
          [motif, resolvedAssetId]
        );
      }
      await conn.execute(
        'UPDATE assets SET statut = ?, updated_at = NOW() WHERE id = ?',
        [nouveau_statut, resolvedAssetId]
      );
    });

    try {
      await query(
        'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)',
        [req.user?.id || null, 'AFFECTATION_RESTITUTION', 'asset', resolvedAssetId, JSON.stringify({ affectation_id: targetAffId, motif, nouveau_statut })]
      );
    } catch (_) {}

    return success(res, { asset_id: resolvedAssetId, affectation_id: targetAffId, statut: nouveau_statut }, 'Restitution enregistrée avec succès');
  } catch (err) {
    logger.error('Erreur retrait/restitution:', err);
    return error(res, 'Erreur lors de la restitution: ' + err.message, 500);
  }
}

async function update(req, res) {
  try {
    const id = parseInt(req.params.id);
    const { user_id, date_attribution, date_retrait, motif, actif, nom, prenom, departement, site } = req.body;

    const existing = await query('SELECT * FROM affectations WHERE id = ?', [id]);
    if (!existing || !existing.length) return error(res, 'Affectation introuvable', 404);
    
    const affectation = existing[0];
    const asset_id = affectation.asset_id;

    await transaction(async (conn) => {
      let finalUserId = user_id;
      if (!finalUserId && nom && prenom) {
        const [userResult] = await conn.execute(
          'INSERT INTO utilisateurs (nom, prenom, departement, site) VALUES (?, ?, ?, ?)',
          [nom.trim(), prenom.trim(), departement ? departement.trim() : null, site ? site.trim() : null]
        );
        finalUserId = userResult.insertId;
      }

      if (finalUserId && (nom !== undefined || prenom !== undefined || departement !== undefined || site !== undefined)) {
        await conn.execute(
          `UPDATE utilisateurs
           SET nom = COALESCE(?, nom), prenom = COALESCE(?, prenom),
               departement = COALESCE(?, departement), site = COALESCE(?, site)
           WHERE id = ?`,
          [
            nom?.trim() || null,
            prenom?.trim() || null,
            departement?.trim() || null,
            site?.trim() || null,
            finalUserId,
          ]
        );
      }

      let updateFields = [];
      let params = [];

      if (finalUserId !== undefined) { updateFields.push('user_id = ?'); params.push(finalUserId); }
      if (date_attribution !== undefined) { updateFields.push('date_attribution = ?'); params.push(date_attribution); }
      if (date_retrait !== undefined) { updateFields.push('date_retrait = ?'); params.push(date_retrait); }
      if (motif !== undefined) { updateFields.push('motif = ?'); params.push(motif); }
      if (actif !== undefined) { updateFields.push('actif = ?'); params.push(actif ? 1 : 0); }

      if (updateFields.length > 0) {
        params.push(id);
        await conn.execute(
          `UPDATE affectations SET ${updateFields.join(', ')} WHERE id = ?`,
          params
        );
      }

      // Mettre à jour le statut de l'asset si le statut actif a changé
      if (actif !== undefined && actif !== (affectation.actif === 1)) {
        const nouveauStatutAsset = actif ? 'en_service' : 'en_stock';
        await conn.execute(
          'UPDATE assets SET statut = ?, updated_at = NOW() WHERE id = ?',
          [nouveauStatutAsset, asset_id]
        );
      }
    });

    return success(res, null, 'Affectation mise à jour');
  } catch (err) {
    logger.error('Erreur update affectation:', err);
    return error(res, err.message || 'Erreur lors de la mise à jour', 500);
  }
}

async function remove(req, res) {
  try {
    const id = parseInt(req.params.id);
    
    const existing = await query('SELECT * FROM affectations WHERE id = ?', [id]);
    if (!existing || !existing.length) return error(res, 'Affectation introuvable', 404);

    const affectation = existing[0];

    await transaction(async (conn) => {
      await conn.execute('DELETE FROM affectations WHERE id = ?', [id]);
      
      // Si on supprime une affectation active, on remet l'asset en stock
      if (affectation.actif === 1) {
        await conn.execute(
          'UPDATE assets SET statut = "en_stock", updated_at = NOW() WHERE id = ?',
          [affectation.asset_id]
        );
      }
    });

    return success(res, null, 'Affectation supprimée');
  } catch (err) {
    logger.error('Erreur remove affectation:', err);
    return error(res, 'Erreur lors de la suppression', 500);
  }
}

async function generatePdf(req, res) {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return error(res, 'ID d\'affectation invalide', 400);

    if (!PDFDocument) {
      PDFDocument = require('pdfkit');
    }
    if (!PDFDocument) {
      return error(res, 'Générateur PDF non disponible', 500);
    }

    const rows = await query(`
      SELECT 
        af.id, af.date_attribution, af.date_retrait, af.motif, af.actif,
        a.id as asset_id, a.\`Nom Machine\` as asset_tag, a.serial_number, a.marque, a.modele, a.type, a.statut,
        a.site as asset_site, a.departement as asset_dept,
        u.id as user_id, u.nom as user_nom, u.prenom as user_prenom, u.departement as user_dept, u.site as user_site,
        u.email as user_email, u.telephone as user_tel,
        s.ram, s.stockage, s.cpu, s.os, s.version_os, s.mac_address, s.imei,
        sec.defender, sec.edr, sec.intune, sec.entra_id, sec.bitlocker, sec.onedrive,
        c.date_acquisition, c.prix, c.bon_commande
      FROM affectations af
      JOIN assets a ON a.id = af.asset_id
      JOIN utilisateurs u ON u.id = af.user_id
      LEFT JOIN specs s ON s.asset_id = a.id
      LEFT JOIN securite sec ON sec.asset_id = a.id
      LEFT JOIN couts c ON c.asset_id = a.id
      WHERE af.id = ?
    `, [id]);

    if (!rows || rows.length === 0) {
      return error(res, 'Affectation introuvable', 404);
    }

    const aff = rows[0];

    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      info: {
        Title: `Fiche d'affectation - ${aff.asset_tag || aff.id}`,
        Author: 'Direction IT',
        Subject: 'Fiche de décharge et attribution de matériel informatique',
      }
    });

    const filename = `Fiche_Affectation_${aff.asset_tag || aff.id}.pdf`;
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/pdf');
    doc.pipe(res);

    const fullName = `${aff.user_prenom || ''} ${aff.user_nom || ''}`.trim();
    const dateFormatted = aff.date_attribution
      ? new Date(aff.date_attribution).toLocaleDateString('fr-FR')
      : new Date().toLocaleDateString('fr-FR');

    // Logo en haut à droite
    const logoPath = path.join(__dirname, '../../public/logo-cashew-coast.png');
    if (fs.existsSync(logoPath)) {
      doc.image(logoPath, 475, 18, { fit: [75, 42], align: 'right' });
    } else {
      doc.fillColor('#111827').fontSize(14).font('Helvetica-Bold')
         .text('cashew', 450, 26, { align: 'right', width: 100 })
         .text('coast', 450, 40, { align: 'right', width: 100 });
    }

    // Encadré titre principal
    doc.rect(75, 66, 445, 28).lineWidth(0.8).strokeColor('#111827').stroke();
    doc.fillColor('#111827').fontSize(11.5).font('Helvetica-Bold')
       .text("FICHE D'ATTRIBUTION DE MATÉRIEL INFORMATIQUE", 75, 75, { align: 'center', width: 445 });

    let currentY = 118;

    function drawBulletField(label, value, y) {
      doc.fillColor('#111827').fontSize(9.5).font('Helvetica-Bold')
         .text('•', 58, y);
      doc.font('Helvetica').text(label, 72, y);
      const labelWidth = doc.widthOfString(label);
      const valX = 72 + labelWidth + 6;
      const valStr = value && String(value).trim()
        ? String(value).trim()
        : '.................................................................';
      doc.font(value && String(value).trim() ? 'Helvetica-Bold' : 'Helvetica')
         .text(valStr, valX, y, { width: 545 - valX, ellipsis: true });
      return y + 20;
    }

    function drawSeparator(y) {
      doc.moveTo(45, y).lineTo(550, y).lineWidth(0.6).strokeColor('#334155').stroke();
      return y + 16;
    }

    function drawCheckbox(x, y, label) {
      doc.rect(x, y + 1, 8.5, 8.5).lineWidth(0.7).strokeColor('#111827').stroke();
      doc.fillColor('#111827').fontSize(9).font('Helvetica').text(label, x + 14, y);
    }

    // 1. Informations sur l'utilisateur
    doc.fillColor('#111827').fontSize(10.5).font('Helvetica-Bold')
       .text("1. Informations sur l'utilisateur", 45, currentY);
    currentY += 20;
    currentY = drawBulletField('Nom & Prénom :', fullName, currentY);
    currentY = drawBulletField('Département / Service :', aff.user_dept || aff.asset_dept || '', currentY);
    currentY = drawBulletField('Fonction :', '', currentY);
    currentY = drawBulletField('Téléphone :', aff.user_tel || '', currentY);
    currentY += 4;
    currentY = drawSeparator(currentY);

    // 2. Matériel attribué
    doc.fillColor('#111827').fontSize(10.5).font('Helvetica-Bold')
       .text('2. Matériel attribué', 45, currentY);
    currentY += 20;
    currentY = drawBulletField('Marque / Modèle :', `${aff.marque || ''} ${aff.modele || ''}`.trim(), currentY);
    currentY = drawBulletField('Numéro de série :', aff.serial_number || '', currentY);
    currentY = drawBulletField('Nom du poste (PC Name) :', aff.asset_tag || '', currentY);
    currentY = drawBulletField("Date d'attribution :", dateFormatted, currentY);
    currentY += 4;

    // Accessoires fournis
    doc.fillColor('#111827').fontSize(9.5).font('Helvetica-Bold')
       .text('Accessoires fournis ', 45, currentY, { continued: true })
       .font('Helvetica')
       .text("(cocher ce qui s'applique)");
    currentY += 16;

    const accBoxHeight = 96;
    doc.rect(45, currentY, 505, accBoxHeight).lineWidth(0.7).strokeColor('#111827').stroke();
    doc.moveTo(250, currentY).lineTo(250, currentY + accBoxHeight).lineWidth(0.7).strokeColor('#111827').stroke();

    // Colonne gauche accessoires
    drawCheckbox(53, currentY + 8, 'Chargeur');
    drawCheckbox(53, currentY + 32, 'Sacoche');
    drawCheckbox(53, currentY + 56, 'Souris');

    // Colonne droite accessoires
    drawCheckbox(258, currentY + 8, 'Clavier');
    drawCheckbox(258, currentY + 26, 'Écran (Marque / N° Série) :');
    doc.fillColor('#111827').fontSize(9).font('Helvetica')
       .text('..................................................................', 258, currentY + 41);
    drawCheckbox(258, currentY + 62, 'Autre :');
    doc.text('..................................................................', 258, currentY + 77);

    currentY += accBoxHeight + 14;
    currentY = drawSeparator(currentY);

    // 3. Engagement de l'utilisateur
    doc.fillColor('#111827').fontSize(10.5).font('Helvetica-Bold')
       .text("3. Engagement de l'utilisateur", 45, currentY);
    currentY += 18;

    const nomEngagement = fullName || '...................................................';
    doc.fillColor('#111827').fontSize(9.5).font('Helvetica')
       .text(`Je, soussigné(e) ${nomEngagement}, reconnais avoir reçu le matériel ci-dessus.`, 45, currentY, { width: 505 });
    currentY += 16;
    doc.text("Je m'engage à :", 45, currentY);
    currentY += 16;

    const engagements = [
      'en assurer la bonne utilisation',
      'signaler immédiatement toute perte, panne ou dysfonctionnement,',
      'restituer le matériel en bon état en cas de départ ou de changement de poste.',
    ];
    engagements.forEach((item) => {
      doc.text('•', 58, currentY);
      doc.text(item, 72, currentY, { width: 478 });
      currentY += 16;
    });
    currentY += 8;

    // 4. Cadre des Signatures (2 colonnes)
    const sigBoxHeight = 112;
    doc.rect(45, currentY, 505, sigBoxHeight).lineWidth(0.7).strokeColor('#111827').stroke();
    doc.moveTo(297, currentY).lineTo(297, currentY + sigBoxHeight).lineWidth(0.7).strokeColor('#111827').stroke();

    // Colonne gauche : Signature de l'utilisateur
    doc.fillColor('#111827').fontSize(9.5).font('Helvetica-Bold')
       .text("Signature de l'utilisateur :", 55, currentY + 8);
    doc.fontSize(9).font('Helvetica')
       .text('Signature :', 55, currentY + 34);

    const sigBeneficiaire = req.body?.signature || req.query?.signature;
    let isSigned = false;
    if (sigBeneficiaire && typeof sigBeneficiaire === 'string') {
      try {
        const base64Clean = sigBeneficiaire.replace(/^data:image\/\w+;base64,/, '');
        const sigBuf = Buffer.from(base64Clean, 'base64');
        doc.image(sigBuf, 108, currentY + 22, { fit: [170, 52], align: 'center' });
        isSigned = true;
      } catch (errSig) {
        logger.warn('Insertion signature PDF échouée:', errSig);
      }
    }
    if (!isSigned) {
      doc.text('..................................................', 105, currentY + 34);
    }

    const sigDate = isSigned ? new Date().toLocaleDateString('fr-FR') : '............................';
    doc.text(`Date : ${sigDate}`, 55, currentY + 84);

    // Colonne droite : Validation IT
    doc.fillColor('#111827').fontSize(9.5).font('Helvetica-Bold')
       .text('Validation IT', 307, currentY + 8);
    doc.fontSize(9).font('Helvetica')
       .text('Matériel remis par :', 307, currentY + 26)
       .text(req.user?.username ? String(req.user.username) : '...............................................................', 307, currentY + 40)
       .text('Signature : ..............................................', 307, currentY + 62)
       .text('Date : .....................................................', 307, currentY + 84);

    doc.end();

  } catch (err) {
    logger.error('Erreur generatePdf affectation:', err);
    return error(res, 'Erreur lors de la génération de la fiche PDF', 500);
  }
}

async function generateRestitutionPdf(req, res) {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return error(res, 'ID d\'affectation invalide', 400);

    if (!PDFDocument) {
      PDFDocument = require('pdfkit');
    }
    if (!PDFDocument) {
      return error(res, 'Générateur PDF non disponible', 500);
    }

    const rows = await query(`
      SELECT 
        af.id, af.date_attribution, af.date_retrait, af.motif, af.actif,
        a.id as asset_id, a.\`Nom Machine\` as asset_tag, a.serial_number, a.marque, a.modele, a.type, a.statut,
        a.site as asset_site, a.departement as asset_dept,
        u.id as user_id, u.nom as user_nom, u.prenom as user_prenom, u.departement as user_dept, u.site as user_site,
        u.email as user_email, u.telephone as user_tel,
        s.ram, s.stockage, s.cpu, s.os, s.version_os, s.mac_address, s.imei
      FROM affectations af
      JOIN assets a ON a.id = af.asset_id
      JOIN utilisateurs u ON u.id = af.user_id
      LEFT JOIN specs s ON s.asset_id = a.id
      WHERE af.id = ?
    `, [id]);

    if (!rows || rows.length === 0) {
      return error(res, 'Affectation introuvable', 404);
    }

    const aff = rows[0];

    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      info: {
        Title: `Fiche de restitution - ${aff.asset_tag || aff.id}`,
        Author: 'Direction IT',
        Subject: 'Procès-verbal de décharge et restitution de matériel informatique',
      }
    });

    const filename = `Fiche_Restitution_${aff.asset_tag || aff.id}.pdf`;
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/pdf');
    doc.pipe(res);

    // En-tête bandeau bleu foncé / ardoise
    doc.rect(40, 40, 515, 68).fill('#1e293b');
    
    doc.fillColor('#f59e0b').fontSize(9).font('Helvetica-Bold')
       .text('DIRECTION DES SYSTÈMES D\'INFORMATION & DU PARC IT', 55, 52);
    
    doc.fillColor('#ffffff').fontSize(13).font('Helvetica-Bold')
       .text('PROCÈS-VERBAL DE RESTITUTION DE MATÉRIEL IT', 55, 67);

    doc.fillColor('#94a3b8').fontSize(8).font('Helvetica')
       .text('Fiche officielle de décharge, contrôle technique et réintégration au parc informatique', 55, 87);

    const dateRestitution = aff.date_retrait 
      ? new Date(aff.date_retrait).toLocaleDateString('fr-FR')
      : new Date().toLocaleDateString('fr-FR');
    const dateAttr = aff.date_attribution 
      ? new Date(aff.date_attribution).toLocaleDateString('fr-FR')
      : '—';
      
    doc.fillColor('#ffffff').fontSize(9).font('Helvetica-Bold')
       .text(`N° REST-${String(aff.id).padStart(4, '0')}`, 430, 52, { align: 'right', width: 110 });
    doc.fillColor('#cbd5e1').fontSize(8).font('Helvetica')
       .text(`Restitué le : ${dateRestitution}`, 430, 68, { align: 'right', width: 110 });
    doc.fillColor('#f59e0b').fontSize(8).font('Helvetica-Bold')
       .text('DÉCHARGE RETOUR', 430, 84, { align: 'right', width: 110 });

    let currentY = 122;

    function drawSectionHeader(title, y) {
      doc.rect(40, y, 515, 20).fill('#f1f5f9');
      doc.rect(40, y, 4, 20).fill('#d97706');
      doc.fillColor('#0f172a').fontSize(8.5).font('Helvetica-Bold').text(title.toUpperCase(), 50, y + 6);
      return y + 26;
    }

    function drawRow(label1, val1, label2, val2, y) {
      doc.fillColor('#64748b').fontSize(8).font('Helvetica-Bold').text(label1, 45, y);
      doc.fillColor('#0f172a').fontSize(8.5).font('Helvetica').text(String(val1 || '—'), 160, y, { width: 120, ellipsis: true });
      
      if (label2) {
        doc.fillColor('#64748b').fontSize(8).font('Helvetica-Bold').text(label2, 290, y);
        doc.fillColor('#0f172a').fontSize(8.5).font('Helvetica').text(String(val2 || '—'), 405, y, { width: 145, ellipsis: true });
      }
      return y + 17;
    }

    // 1. Bénéficiaire restituant
    currentY = drawSectionHeader('1. Collaborateur Restituant le Matériel', currentY);
    currentY = drawRow('Nom & Prénom :', `${aff.user_nom || ''} ${aff.user_prenom || ''}`.trim() || '—', 'Département / Service :', aff.user_dept || aff.asset_dept || '—', currentY);
    currentY = drawRow('Site / Localisation :', aff.user_site || aff.asset_site || '—', 'Email professionnel :', aff.user_email || '—', currentY);
    currentY = drawRow('Période d\'utilisation :', `Attribué le ${dateAttr}`, 'Date de restitution effective :', dateRestitution, currentY);
    currentY += 6;

    // 2. Équipement restitué
    currentY = drawSectionHeader('2. Équipement Informatique Restitué', currentY);
    currentY = drawRow('Nom Machine (Tag) :', aff.asset_tag || '—', 'Type d\'équipement :', (aff.type || '—').toUpperCase(), currentY);
    currentY = drawRow('Marque & Modèle :', `${aff.marque || ''} ${aff.modele || ''}`.trim() || '—', 'Numéro de Série (S/N) :', aff.serial_number || '—', currentY);
    if (aff.imei || aff.mac_address) {
      currentY = drawRow('IMEI / Adresse MAC :', aff.imei || aff.mac_address || '—', 'Motif restitution :', aff.motif || 'Retour de matériel', currentY);
    } else {
      currentY = drawRow('Motif de restitution :', aff.motif || 'Fin de mission / Départ / Renouvellement', '', '', currentY);
    }
    currentY += 6;

    // 3. Contrôle technique et état des accessoires
    currentY = drawSectionHeader('3. Constat Physique, Accessoires & Restitution', currentY);
    currentY = drawRow('État physique du matériel :', 'Bon état général / Conforme', 'Chargeur / Bloc secteur :', 'Restitué avec le poste', currentY);
    currentY = drawRow('Sacoche / Câbles / Adaptateur :', 'Restitué complet', 'Écran & Châssis :', 'Aucun dommage apparent', currentY);
    currentY += 6;

    // 4. Checklist Sécurité & Procédure IT
    currentY = drawSectionHeader('4. Procédure de Réintégration & Sécurité IT', currentY);
    currentY = drawRow('Sauvegarde données utilisateur :', 'Effectuée / Validée', 'Réinitialisation du poste :', 'En cours / Planifiée', currentY);
    currentY = drawRow('Déconnexion Entra ID / M365 :', 'Profils révoqués', 'Statut après réintégration :', 'Remis en stock IT', currentY);
    currentY += 8;

    // 5. Décharge de responsabilité
    currentY = drawSectionHeader('5. Décharge Mutuelle & Clôture de Prêt', currentY);
    doc.fillColor('#334155').fontSize(7.5).font('Helvetica');
    const terms = [
      '• Le collaborateur atteste avoir remis l\'ensemble du matériel, chargeur et accessoires qui lui avaient été confiés.',
      '• La Direction IT donne quitus au collaborateur pour la garde de cet équipement sous réserve des vérifications techniques.',
      '• Le collaborateur confirme n\'avoir conservé aucune copie de données professionnelles confidentielles sur des supports personnels.',
      '• La présente fiche vaut décharge complète et clôture définitive de l\'affectation N° AFF-' + String(aff.id).padStart(4, '0') + '.'
    ];
    terms.forEach(term => {
      doc.text(term, 45, currentY, { width: 505 });
      currentY += 12;
    });
    currentY += 8;

    // 6. Cadre des Signatures
    doc.rect(40, currentY, 250, 95).strokeColor('#cbd5e1').stroke();
    doc.rect(40, currentY, 250, 18).fill('#f8fafc');
    doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold')
       .text('LE COLLABORATEUR RESTITUANT', 45, currentY + 5);
    doc.fillColor('#64748b').fontSize(7).font('Helvetica')
       .text('Mention "Restitution effectuée en bon état" :', 45, currentY + 23)
       .text(`Nom : ${aff.user_prenom || ''} ${aff.user_nom || ''}`, 45, currentY + 35)
       .text('Date : ___________________', 45, currentY + 78)
       .text('Signature :', 150, currentY + 78);

    const sigRestituant = req.body?.signature || req.query?.signature;
    if (sigRestituant && typeof sigRestituant === 'string') {
      try {
        const base64Clean = sigRestituant.replace(/^data:image\/\w+;base64,/, '');
        const sigBuf = Buffer.from(base64Clean, 'base64');
        doc.image(sigBuf, 140, currentY + 24, { fit: [140, 48], align: 'center' });
        doc.fillColor('#15803d').fontSize(6).font('Helvetica-Bold')
           .text('✓ Restitution émargée numériquement', 45, currentY + 65);
      } catch (errSig) {
        logger.warn('Insertion signature restitution PDF échouée:', errSig);
      }
    }

    doc.rect(305, currentY, 250, 95).strokeColor('#cbd5e1').stroke();
    doc.rect(305, currentY, 250, 18).fill('#f8fafc');
    doc.fillColor('#0f172a').fontSize(8).font('Helvetica-Bold')
       .text('POUR LA DIRECTION IT (RÉCEPTION)', 310, currentY + 5);
    doc.fillColor('#64748b').fontSize(7).font('Helvetica')
       .text('Réception, contrôle technique et quitus accordé :', 310, currentY + 23)
       .text('Gestionnaire du Parc / Support IT', 310, currentY + 35)
       .text('Date : ___________________', 310, currentY + 78)
       .text('Cachet & Signature :', 415, currentY + 78);

    // Bas de page
    doc.fillColor('#94a3b8').fontSize(7).font('Helvetica')
       .text('Direction IT Bouaké • Procès-Verbal Officiel de Restitution de Matériel Informatique', 40, 785, { align: 'center', width: 515 });

    doc.end();

  } catch (err) {
    logger.error('Erreur generateRestitutionPdf affectation:', err);
    return error(res, 'Erreur lors de la génération du procès-verbal de restitution', 500);
  }
}

module.exports = { list, create, retrait, update, remove, generatePdf, generateRestitutionPdf };
