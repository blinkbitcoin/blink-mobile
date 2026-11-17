import { groupTitleGap, radius, spacing } from '@app/rne-theme/tokens';

describe('brand spacing and radius tokens', () => {
  it('steps the spacing scale up from 3 to 30', () => {
    expect(spacing).toEqual({ xs: 3, sm: 5, md: 8, lg: 10, xl: 14, xxl: 20, xxxl: 30 });

    const steps = Object.values(spacing);
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    }
  });

  it('composes the larger gaps by doubling the largest step', () => {
    expect(2 * spacing.xxxl).toBe(60);
    expect(3 * spacing.xxxl).toBe(90);
  });

  it('offers a small, a large and a fully rounded radius', () => {
    expect(radius).toEqual({ sm: 8, lg: 16, full: 999 });
  });

  it('spaces a title 5 above what it labels', () => {
    expect(groupTitleGap).toBe(spacing.sm);
    expect(groupTitleGap).toBe(5);
  });
});
