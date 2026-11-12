import { dark, light } from '@app/rne-theme/colors';

const fixedKeys = [
  'transparent',
  '_white',
  '_black',
  '_lightGrey',
  '_lighterGrey',
  '_lightBlue',
  '_darkGrey',
  '_cardPill',
  '_blue',
  '_orange',
  '_sky',
  '_green',
  '_primary1',
  '_primary2',
  '_warningLight',
  'error',
  'red',
] as const;

describe('colors', () => {
  it('gives both palettes the same set of colour names', () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  it('keeps the underscored brand constants and the error reds identical across modes', () => {
    fixedKeys.forEach((key) => {
      expect(dark[key]).toBe(light[key]);
    });
    expect(light.error).toBe('#DC2626');
    expect(light.red).toBe(light.error);
    expect(light.transparent).toBe('rgba(0, 0, 0, 0)');
  });

  it('swaps white and black in dark mode', () => {
    expect(light.backgroundDefault).toBe('#FFFFFF');
    expect(light.textOnBackground).toBe('#000000');
    expect(dark.backgroundDefault).toBe('#000000');
    expect(dark.textOnBackground).toBe('#FFFFFF');
  });

  it('reverses the primary ramp in dark mode', () => {
    expect([light.accent, light.accent2, light.accent3, light.accent4]).toEqual([
      '#fc5805',
      '#fd800b',
      '#fe990d',
      '#ffad0d',
    ]);
    expect([dark.accent, dark.accent2, dark.accent3, dark.accent4]).toEqual([
      '#ffad0d',
      '#fe990d',
      '#fd800b',
      '#fc5805',
    ]);
  });

  it('pins the light greys and surfaces', () => {
    expect(light).toMatchObject({
      blue5: '#4453E2',
      grey0: '#3A3C51',
      grey1: '#393939',
      grey2: '#9292A0',
      grey3: '#AEAEB8',
      grey4: '#E2E2E4',
      grey5: '#F2F2F4',
      grey6: '#E7E7E7',
      grey7: '#F9F9F9',
      loaderForeground: '#ecebeb',
      loaderBackground: '#f3f3f3',
      backdropWhite: 'rgba(0, 0, 0, 0.06)',
      backdropWhiter: 'rgba(0, 0, 0, 0.12)',
      error9: '#FEE2E2',
      warning: '#E18E02',
    });
  });

  it('pins the dark greys and surfaces', () => {
    expect(dark).toMatchObject({
      blue5: '#F0F0F7',
      grey0: '#FAF9F9',
      grey1: '#E9E8E8',
      grey2: '#CCCCCC',
      grey3: '#949494',
      grey4: '#393939',
      grey5: '#1d1d1d',
      grey6: '#2B2B2B',
      grey7: '#0F0F0F',
      loaderForeground: '#3c3b3b',
      loaderBackground: '#131313',
      backdropWhite: 'rgba(255, 255, 255, 0.06)',
      backdropWhiter: 'rgba(255, 255, 255, 0.12)',
      error9: '#7F1D1D',
      warning: '#FFC563',
    });
  });
});
