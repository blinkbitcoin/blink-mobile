import { timing } from '@app/rne-theme/timing';

describe('timing', () => {
  it('sets quick animations to 300 ms', () => {
    expect(timing).toEqual({ quick: 300 });
  });
});
