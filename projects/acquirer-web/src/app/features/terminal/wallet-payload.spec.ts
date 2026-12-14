import { parseWalletPayload, walletPayloadProblem } from './wallet-payload';

const NOW = new Date('2026-12-14T10:00:00Z');
const QR = {
  token: '9900001234567890',
  cryptogram: 'AbCdEf0123456789xyz',
  atc: 3,
  amount: 2500,
  issuedAt: '2026-12-14T09:59:30Z',
  expiresAt: '2026-12-14T10:00:30Z',
};

function parse(value: unknown) {
  return parseWalletPayload(typeof value === 'string' ? value : JSON.stringify(value));
}

describe('contenu du QR du portefeuille', () => {
  it('reads_the_token_service_cryptogram_and_keeps_only_wallet_data_for_the_request', () => {
    const result = parse(QR);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.wallet).toEqual({ token: QR.token, cryptogram: QR.cryptogram, atc: 3 });
      expect(result.payload.amount).toBe(2500);
      expect(result.payload.expiresAt?.toISOString()).toBe('2026-12-14T10:00:30.000Z');
    }
  });

  it('accepts_the_minimal_payload_without_amount_nor_expiry', () => {
    const result = parse({ token: QR.token, cryptogram: QR.cryptogram, atc: 1 });
    expect(result).toMatchObject({ ok: true, payload: { amount: null, expiresAt: null } });
  });

  it.each([
    ['du texte', 'bonjour'],
    ['un tableau', '[1,2]'],
    ['un token trop court', { ...QR, token: '1234' }],
    ['un token qui ressemble à un PAN avec espaces', { ...QR, token: '9900 0012 3456 7890' }],
    ['un cryptogramme trop court', { ...QR, cryptogram: 'abc' }],
    ['un ATC nul', { ...QR, atc: 0 }],
    ['un ATC décimal', { ...QR, atc: 1.5 }],
    ['un montant décimal', { ...QR, amount: 25.5 }],
    ['un montant en texte', { ...QR, amount: '2500' }],
    ['une expiration illisible', { ...QR, expiresAt: 'demain' }],
  ])('rejects_%s', (_what, value) => {
    const result = parse(value);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/QR/);
    }
  });

  it('warns_before_sending_an_expired_qr_or_one_for_another_amount', () => {
    const result = parse(QR);
    if (!result.ok) {
      throw new Error('QR attendu valide');
    }
    expect(walletPayloadProblem(result.payload, 2500, NOW)).toBeNull();
    expect(walletPayloadProblem(result.payload, 2600, NOW)).toMatch(/montant/);
    expect(walletPayloadProblem(result.payload, 2500, new Date('2026-12-14T10:00:31Z'))).toMatch(/expiré/);
  });
});
