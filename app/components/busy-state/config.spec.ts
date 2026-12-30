import {
  CHIP_SIZE,
  CHIP_TRAVEL,
  CONNECTOR_LENGTH,
  DASH_OFF,
  DASH_ON,
  DASH_PERIOD,
  ENTRANCE_DELAY_MS,
  ENTRANCE_DURATION_MS,
  MIN_VISIBLE_MS,
  ROW_WIDTH,
  Z_CONNECTOR,
  Z_ICON_1,
  Z_ICON_2,
} from '@app/components/busy-state/config';

describe('busy-state config', () => {
  it('marches the dashes one whole period, so the loop wraps without a seam', () => {
    expect(DASH_PERIOD).toBe(DASH_ON + DASH_OFF);
    expect(DASH_PERIOD).toBe(8);
  });

  it('sizes the row to two chips and the connector between them', () => {
    expect(ROW_WIDTH).toBe(2 * CHIP_SIZE + CONNECTOR_LENGTH);
    expect(ROW_WIDTH).toBe(164);
  });

  it('moves each chip half of the final centre-to-centre distance', () => {
    expect(CHIP_TRAVEL * 2).toBe(CHIP_SIZE + CONNECTOR_LENGTH);
  });

  it('keeps the busy state up for at least its pause and entrance', () => {
    expect(MIN_VISIBLE_MS).toBe(ENTRANCE_DELAY_MS + ENTRANCE_DURATION_MS);
  });

  it('stacks the first icon over the second, and both over the connector', () => {
    expect(Z_ICON_1).toBeGreaterThan(Z_ICON_2);
    expect(Z_ICON_2).toBeGreaterThan(Z_CONNECTOR);
  });
});
