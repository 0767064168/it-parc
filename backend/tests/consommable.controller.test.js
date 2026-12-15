'use strict';

jest.mock('../src/models/consommable.model', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  adjustStock: jest.fn(),
}));

jest.mock('../src/config/db', () => ({
  query: jest.fn().mockResolvedValue([]),
}));

jest.mock('../src/services/email.service', () => ({
  sendStockCritiqueAlert: jest.fn().mockResolvedValue(undefined),
}));

const ConsommableModel = require('../src/models/consommable.model');
const { adjustStock } = require('../src/controllers/consommable.controller');

function mockRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

describe('consommable.controller - adjustStock', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('retourne 400 si diff est nul ou invalide', async () => {
    const req = { params: { id: '1' }, body: { diff: 0 }, app: { get: jest.fn() } };
    const res = mockRes();

    await adjustStock(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(ConsommableModel.adjustStock).not.toHaveBeenCalled();
  });

  test('retourne 404 si consommable introuvable', async () => {
    ConsommableModel.findById.mockResolvedValueOnce(null);
    const req = { params: { id: '99' }, body: { diff: 1 }, app: { get: jest.fn() } };
    const res = mockRes();

    await adjustStock(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  test('retourne 400 si stock insuffisant pour une sortie', async () => {
    ConsommableModel.findById.mockResolvedValueOnce({ id: 1, nom: 'Toner', quantite: 0, seuil_alerte: 5 });
    const req = { params: { id: '1' }, body: { diff: -1 }, app: { get: jest.fn() } };
    const res = mockRes();

    await adjustStock(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(ConsommableModel.adjustStock).not.toHaveBeenCalled();
  });

  test('ajuste le stock et émet low_stock_warning sous le seuil d’alerte', async () => {
    const emit = jest.fn();
    ConsommableModel.findById
      .mockResolvedValueOnce({ id: 1, nom: 'Toner HP', quantite: 4, seuil_alerte: 5 })
      .mockResolvedValueOnce({ id: 1, nom: 'Toner HP', quantite: 3, seuil_alerte: 5 });
    ConsommableModel.adjustStock.mockResolvedValueOnce(undefined);

    const req = { params: { id: '1' }, body: { diff: -1 }, app: { get: () => ({ emit }) } };
    const res = mockRes();

    await adjustStock(req, res);

    expect(ConsommableModel.adjustStock).toHaveBeenCalledWith(1, -1);
    expect(emit).toHaveBeenCalledWith('low_stock_warning', expect.objectContaining({
      consommable: expect.objectContaining({ id: 1, quantite: 3 }),
    }));
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
