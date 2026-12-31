import { middleCutToFit } from './middle-cut';

const INVOICE = 'lnbcrt10u1p5abcdefghijklmnopqrstuvwxyz0123456789';

describe('middleCutToFit', () => {
  it('leaves the value whole before the row has been measured', () => {
    expect(middleCutToFit({ value: INVOICE, width: 0, fontSize: 12 })).toBe(INVOICE);
  });

  it('leaves a value that fits whole', () => {
    expect(middleCutToFit({ value: 'abc123', width: 200, fontSize: 12 })).toBe('abc123');
  });

  it('cuts the middle of a value that does not fit, keeping both ends', () => {
    // 72 / (12 * 0.6) = 10 glyphs: 9 kept around the ellipsis, the extra one on the left
    const cut = middleCutToFit({ value: INVOICE, width: 72, fontSize: 12 });

    expect(cut).toBe('lnbcr…6789');
    expect(cut).toHaveLength(10);
  });

  it('keeps a character on each side however narrow the row', () => {
    expect(middleCutToFit({ value: INVOICE, width: 1, fontSize: 12 })).toBe('l…9');
  });
});
