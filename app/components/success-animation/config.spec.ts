import { ANIMATION_DELAY, ANIMATION_DURATION } from '@app/components/success-animation/config';

describe('success animation config', () => {
  it('runs the success animations for 3 seconds', () => {
    expect(ANIMATION_DURATION).toBe(3000);
  });

  it('starts the success animations after 50ms', () => {
    expect(ANIMATION_DELAY).toBe(50);
  });
});
