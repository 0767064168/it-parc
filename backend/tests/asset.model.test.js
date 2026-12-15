'use strict';

jest.mock('../src/config/db', () => ({
  query: jest.fn(),
  transaction: jest.fn(),
}));

const { query, transaction } = require('../src/config/db');
const AssetModel = require('../src/models/asset.model');

describe('AssetModel - utilisateur_actuel & filtres affectation', () => {
  let mockConn;

  beforeEach(() => {
    jest.clearAllMocks();
    mockConn = { execute: jest.fn() };
    transaction.mockImplementation(async (fn) => fn(mockConn));
  });

  test('create() réutilise un utilisateur existant et crée une affectation active', async () => {
    mockConn.execute
      // INSERT INTO assets
      .mockResolvedValueOnce([{ insertId: 42 }])
      // SELECT affectation active
      .mockResolvedValueOnce([[]])
      // SELECT utilisateur existant
      .mockResolvedValueOnce([[{ id: 7 }]])
      // UPDATE affectations SET actif = 0
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      // INSERT INTO affectations
      .mockResolvedValueOnce([{ insertId: 99 }]);

    const assetId = await AssetModel.create({
      asset: {
        asset_tag: 'PC-CC-IT-MARCEL',
        serial_number: 'SN123',
        marque: 'Dell',
        modele: 'Latitude',
        type: 'laptop',
        statut: 'en_service',
        site: 'BOUAKE',
        departement: 'Direction IT',
      },
      utilisateur_actuel: 'Marcel Ouattara',
    });

    expect(assetId).toBe(42);
    expect(mockConn.execute).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO affectations'),
      [42, 7, 'Affecté depuis le formulaire Inventaire du parc']
    );
  });

  test('create() crée un nouvel utilisateur à la volée si introuvable', async () => {
    mockConn.execute
      // INSERT INTO assets
      .mockResolvedValueOnce([{ insertId: 50 }])
      // SELECT affectation active
      .mockResolvedValueOnce([[]])
      // SELECT utilisateur existant
      .mockResolvedValueOnce([[]])
      // INSERT INTO utilisateurs
      .mockResolvedValueOnce([{ insertId: 15 }])
      // UPDATE affectations SET actif = 0
      .mockResolvedValueOnce([{ affectedRows: 0 }])
      // INSERT INTO affectations
      .mockResolvedValueOnce([{ insertId: 100 }]);

    const assetId = await AssetModel.create({
      asset: {
        asset_tag: 'PC-CC-IT-YVES',
        serial_number: 'SN456',
        marque: 'HP',
        modele: 'EliteBook',
        type: 'laptop',
        site: 'ABIDJAN',
        departement: 'Direction IT',
      },
      utilisateur_actuel: 'Yves Kouassi',
    });

    expect(assetId).toBe(50);
    expect(mockConn.execute).toHaveBeenCalledWith(
      'INSERT INTO utilisateurs (nom, prenom, departement, site) VALUES (?, ?, ?, ?)',
      ['Kouassi', 'Yves', 'Direction IT', 'ABIDJAN']
    );
    expect(mockConn.execute).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO affectations'),
      [50, 15, 'Affecté depuis le formulaire Inventaire du parc']
    );
  });

  test('update() ignore utilisateur_actuel dans UPDATE assets et clôture l’affectation si null', async () => {
    mockConn.execute
      // UPDATE assets
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      // SELECT affectation active
      .mockResolvedValueOnce([[{ id: 12, nom: 'Ouattara', prenom: 'Marcel' }]])
      // UPDATE affectations SET actif = 0
      .mockResolvedValueOnce([{ affectedRows: 1 }]);

    await AssetModel.update(42, {
      asset: { marque: 'Lenovo', utilisateur_actuel: 'ignored' },
      utilisateur_actuel: null,
    });

    const updateAssetsCall = mockConn.execute.mock.calls[0];
    expect(updateAssetsCall[0]).toContain('UPDATE assets SET `marque` = ?, updated_at = NOW() WHERE id = ?');
    expect(updateAssetsCall[0]).not.toContain('utilisateur_actuel');
    expect(mockConn.execute).toHaveBeenCalledWith(
      'UPDATE affectations SET actif = 0, date_retrait = CURRENT_DATE WHERE asset_id = ? AND actif = 1',
      [42]
    );
  });

  test('findAll() filtre par attribution (assigned=true / false)', async () => {
    query.mockResolvedValueOnce([{ total: 1 }]).mockResolvedValueOnce([{ id: 1 }]);
    await AssetModel.findAll({ assigned: 'true' });
    expect(query.mock.calls[0][0]).toContain('af.id IS NOT NULL');

    query.mockResolvedValueOnce([{ total: 2 }]).mockResolvedValueOnce([{ id: 2 }, { id: 3 }]);
    await AssetModel.findAll({ assigned: 'false' });
    expect(query.mock.calls[2][0]).toContain('af.id IS NULL');
  });
});
