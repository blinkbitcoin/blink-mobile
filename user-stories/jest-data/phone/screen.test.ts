/* The phone's screen, as the app and the driver both read it. */
import { Dimensions, PixelRatio } from 'react-native';
import { SCREEN } from './screen';

describe('the phone’s screen', () => {
  it('is as wide as a phone and not as a tablet', () => {
    for (const area of ['window', 'screen'] as const)
      expect(Dimensions.get(area)).toMatchObject({ width: 390, height: 844 });
    expect(SCREEN).toEqual({ width: 390, height: 844 });
  });

  it('shows text at the size the app gives it', () => {
    expect(PixelRatio.getFontScale()).toBe(1);
    expect(PixelRatio.get()).toBe(3);
  });
});
