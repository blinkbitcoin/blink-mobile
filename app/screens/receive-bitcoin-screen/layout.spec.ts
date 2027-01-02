import { RECEIVE_ACTIONS_GAP, RECEIVE_INPUTS_GUTTER } from './layout';

describe('receive screen layout', () => {
  it('keeps the gutter and the action-row gap the 320dp row budget is checked against', () => {
    expect(RECEIVE_INPUTS_GUTTER).toBe(20);
    expect(RECEIVE_ACTIONS_GAP).toBe(10);
  });
});
