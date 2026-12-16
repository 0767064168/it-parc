'use strict';

const mockExecute = jest.fn();
const mockQuery = jest.fn();

jest.mock('../src/config/db', () => ({
  query: (...args) => mockQuery(...args),
  transaction: (callback) => callback({ execute: mockExecute }),
}));

jest.mock('../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

const mockPdfTextCalls = [];
const mockPdfInstance = {
  pipe: jest.fn(),
  image: jest.fn().mockReturnThis(),
  fillColor: jest.fn().mockReturnThis(),
  fontSize: jest.fn().mockReturnThis(),
  font: jest.fn().mockReturnThis(),
  text: jest.fn((...args) => {
    mockPdfTextCalls.push(String(args[0] ?? ''));
    return mockPdfInstance;
  }),
  rect: jest.fn().mockReturnThis(),
  lineWidth: jest.fn().mockReturnThis(),
  strokeColor: jest.fn().mockReturnThis(),
  stroke: jest.fn().mockReturnThis(),
  moveTo: jest.fn().mockReturnThis(),
  lineTo: jest.fn().mockReturnThis(),
  widthOfString: jest.fn(() => 80),
  end: jest.fn(),
};

jest.mock('pdfkit', () => jest.fn(() => mockPdfInstance));

const { update, generatePdf, generateRestitutionPdf } = require('../src/controllers/affectation.controller');

describe('update affectation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('updates the assigned user profile and assignment fields', async () => {
    mockQuery.mockResolvedValueOnce([{ id: 12, asset_id: 8, user_id: 7, actif: 1 }]);
    const req = {
      params: { id: '12' },
      body: {
        user_id: 7,
        nom: 'DUPONT',
        prenom: 'Jean',
        departement: 'IT',
        site: 'Bouaké',
        date_attribution: '2026-11-23',
        motif: 'Réaffectation',
        actif: true,
      },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await update(req, res);

    expect(mockExecute).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('UPDATE utilisateurs'),
      ['DUPONT', 'Jean', 'IT', 'Bouaké', 7],
    );
    expect(mockExecute).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('UPDATE affectations SET'),
      [7, '2026-11-23', 'Réaffectation', 1, 12],
    );
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: true,
      message: 'Affectation mise à jour',
    }));
  });
});

describe('affectation PDF sheets (attribution & restitution)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPdfTextCalls.length = 0;
  });

  const sampleAffRow = {
    id: 12,
    date_attribution: '2026-10-01',
    date_retrait: '2026-12-16',
    motif: 'Fin de mission',
    actif: 0,
    asset_id: 8,
    asset_tag: 'PC-CC-IT-YVES',
    serial_number: 'SN999',
    marque: 'Dell',
    modele: 'Latitude 5540',
    type: 'laptop',
    statut: 'en_stock',
    asset_site: 'BOUAKE',
    asset_dept: 'Direction IT',
    user_id: 7,
    user_nom: 'KOUASSI',
    user_prenom: 'YVES',
    user_dept: 'Direction IT',
    user_site: 'BOUAKE',
    user_tel: '0102030405',
  };

  test('generatePdf génère la fiche d’attribution', async () => {
    mockQuery.mockResolvedValueOnce([sampleAffRow]);
    const req = { params: { id: '12' }, user: { username: 'admin' }, body: {}, query: {} };
    const res = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await generatePdf(req, res);

    expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', 'inline; filename="Fiche_Affectation_PC-CC-IT-YVES.pdf"');
    expect(mockPdfTextCalls).toContain("FICHE D'ATTRIBUTION DE MATÉRIEL INFORMATIQUE");
    expect(mockPdfTextCalls).toContain('2. Matériel attribué');
    expect(mockPdfInstance.end).toHaveBeenCalled();
  });

  test('generateRestitutionPdf utilise le même format adapté au retour matériel', async () => {
    mockQuery.mockResolvedValueOnce([sampleAffRow]);
    const req = { params: { id: '12' }, user: { username: 'tech.it' }, body: {}, query: {} };
    const res = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await generateRestitutionPdf(req, res);

    expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', 'inline; filename="Fiche_Restitution_PC-CC-IT-YVES.pdf"');
    expect(mockPdfTextCalls).toContain('FICHE DE RESTITUTION DE MATÉRIEL INFORMATIQUE');
    expect(mockPdfTextCalls).toContain('2. Matériel restitué');
    expect(mockPdfTextCalls).toContain('3. Décharge de restitution');
    expect(mockPdfTextCalls).toContain('Matériel réceptionné par :');
    expect(mockPdfInstance.end).toHaveBeenCalled();
  });
});
