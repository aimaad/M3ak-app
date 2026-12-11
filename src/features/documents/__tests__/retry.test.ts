const mockRpc = jest.fn(() => Promise.resolve({ error: null }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));

import { isRetryable, withDocumentRetries } from '../retry';

const f = { rentalId: 'r', kind: 'avenant' as const, refId: 'a' };

describe('withDocumentRetries', () => {
  beforeEach(() => mockRpc.mockClear());
  it('réussit au 3e essai sans rien signaler', async () => {
    const task = jest.fn().mockRejectedValueOnce(new Error('x')).mockRejectedValueOnce(new Error('x')).mockResolvedValue('ok');
    await expect(withDocumentRetries(task, f, 0)).resolves.toBe('ok');
    expect(task).toHaveBeenCalledTimes(3);
    expect(mockRpc).not.toHaveBeenCalled();
  });
  it('après 3 échecs : signale au serveur puis relance l\'erreur', async () => {
    const task = jest.fn().mockRejectedValue(new Error('pdf_upload_failed'));
    await expect(withDocumentRetries(task, f, 0)).rejects.toThrow('pdf_upload_failed');
    expect(task).toHaveBeenCalledTimes(3);
    expect(mockRpc).toHaveBeenCalledWith('report_document_failure', expect.objectContaining({ p_rental_id: 'r', p_kind: 'avenant', p_ref_id: 'a' }));
  });
  it('erreur de réglage (logo absent) : un seul essai, rien signalé', async () => {
    const task = jest.fn().mockRejectedValue(Object.assign(new Error('logo_missing'), { code: 'logo_missing' }));
    await expect(withDocumentRetries(task, f, 0)).rejects.toThrow();
    expect(task).toHaveBeenCalledTimes(1);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(isRetryable(new Error('network'))).toBe(true);
  });
});
