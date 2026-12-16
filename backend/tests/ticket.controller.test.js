'use strict';

const mockExecute = jest.fn();
const mockQuery = jest.fn();

jest.mock('../src/config/db', () => ({
  query: (...args) => mockQuery(...args),
  transaction: (callback) => callback({ execute: mockExecute }),
}));

jest.mock('../src/services/email.service', () => ({
  sendTicketCreatedNotification: jest.fn().mockResolvedValue(undefined),
  sendTicketStatusNotification: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

const { update } = require('../src/controllers/ticket.controller');

describe('ticket.controller - update resolution & technician', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('update() calcule temps_resolution_min et met à jour technicien_id quand statut=resolu', async () => {
    const createdAt = new Date(Date.now() - 45 * 60 * 1000).toISOString();
    mockQuery
      .mockResolvedValueOnce([{
        id: 5,
        numero: 'TKT-0005',
        titre: 'Panne imprimante',
        description: 'Bourrage papier',
        priorite: 'moyenne',
        type: 'incident',
        statut: 'en_cours',
        technicien_id: null,
        sla_deadline: null,
        closed_at: null,
        temps_resolution_min: null,
        created_at: createdAt,
      }])
      .mockResolvedValueOnce([{ id: 5, statut: 'resolu', technicien_id: 3 }]);

    mockExecute.mockResolvedValue([{ affectedRows: 1 }]);

    const req = {
      params: { id: '5' },
      user: { id: 1, role: 'admin' },
      body: {
        statut: 'resolu',
        technicien_id: 3,
      },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await update(req, res);

    const updateCall = mockExecute.mock.calls.find(([sql]) => sql.includes('UPDATE tickets SET'));
    expect(updateCall).toBeDefined();
    expect(updateCall[0]).toContain('temps_resolution_min = ?');
    expect(updateCall[1][4]).toBe('resolu');
    expect(updateCall[1][5]).toBe(3);
    expect(updateCall[1][7]).toBeInstanceOf(Date);
    expect(updateCall[1][8]).toBeGreaterThanOrEqual(44);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: true,
      message: 'Ticket mis à jour',
    }));
  });
});
