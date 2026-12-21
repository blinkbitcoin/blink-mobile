import { resolveSparkDestination } from '@app/screens/send-bitcoin-screen/payment-destination/spark';

describe('resolveSparkDestination', () => {
  it('returns valid destination when network matches', () => {
    const result = resolveSparkDestination({
      address: 'spark1abc...',
      identityPublicKey: 'pubkey123',
      networkMatch: true,
    });

    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.validDestination).toEqual(
      expect.objectContaining({
        paymentType: 'spark',
        address: 'spark1abc...',
        identityPublicKey: 'pubkey123',
      }),
    );
    expect(result.destinationDirection).toBe('Send');
  });

  it('returns invalid with WrongNetwork when network does not match', () => {
    const result = resolveSparkDestination({
      address: 'spark1abc...',
      identityPublicKey: 'pubkey123',
      networkMatch: false,
    });

    expect(result.valid).toBe(false);
    if (result.valid) return;
    expect(result.invalidReason).toBe('WrongNetwork');
  });
});

describe('spark destination payment detail', () => {
  it('refuses to build a payment detail until the destination is wrapped', () => {
    const result = resolveSparkDestination({
      address: 'spark1abc...',
      identityPublicKey: 'pubkey123',
      networkMatch: true,
    });
    if (!result.valid || !('createPaymentDetail' in result)) {
      throw new Error('expected a send destination');
    }

    expect(() =>
      result.createPaymentDetail({
        convertMoneyAmount: jest.fn(),
        sendingWalletDescriptor: { id: 'w', currency: 'BTC' as never },
      }),
    ).toThrow('Spark destinations must be wrapped via wrapDestination');
  });

  it('reports a network mismatch with an unknown placeholder destination', () => {
    const result = resolveSparkDestination({
      address: 'spark1abc...',
      identityPublicKey: 'pubkey123',
      networkMatch: false,
    });

    expect(result).toEqual({
      valid: false,
      invalidReason: 'WrongNetwork',
      invalidPaymentDestination: { paymentType: 'unknown' },
    });
  });
});
