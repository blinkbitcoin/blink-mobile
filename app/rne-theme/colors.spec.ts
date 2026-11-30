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
    expect(light.error).toBe('#FF5B5B');
    expect(light.red).toBe(light.error);
    expect(light.transparent).toBe('rgba(0, 0, 0, 0)');
  });

  it('swaps white and black in dark mode', () => {
    expect(light.backgroundDefault).toBe('#FFFFFF');
    expect(light.textOnBackground).toBe('#000000');
    expect(dark.backgroundDefault).toBe('#000000');
    expect(dark.textOnBackground).toBe('#FFFFFF');
  });

  it('keeps one accent, with no ramp after it', () => {
    expect(light.accent).toBe('#fc5805');
    expect(dark.accent).toBe('#ffad0d');
    for (const key of ['accent2', 'accent3', 'accent4', 'primary3', 'primary4', 'primary5']) {
      expect(light).not.toHaveProperty(key);
      expect(dark).not.toHaveProperty(key);
    }
  });

  it('pins the light greys and surfaces', () => {
    expect(light).toMatchObject({
      blue5: '#4453E2',
      textPrimary: '#3A3C51',
      textSecondary: '#393939',
      textMuted: '#8C8C97',
      textDisabled: '#AEAEB8',
      neutral: '#E2E2E4',
      surfaceInteractive: '#ECECEE',
      surfacePressed: '#E1E1E3',
      surfaceStatic: '#F2F2F2',
      loaderForeground: '#ecebeb',
      loaderBackground: '#f3f3f3',
      backdrop: 'rgba(0, 0, 0, 0.06)',
      backdropStrong: 'rgba(0, 0, 0, 0.12)',
      errorBackground: '#FEE2E2',
      warning: '#E18E02',
    });
  });

  it('pins the dark greys and surfaces', () => {
    expect(dark).toMatchObject({
      blue5: '#F0F0F7',
      textPrimary: '#FAF9F9',
      textSecondary: '#E9E8E8',
      textMuted: '#CCCCCC',
      textDisabled: '#949494',
      neutral: '#393939',
      surfaceInteractive: '#1d1d1d',
      surfacePressed: '#2B2B2B',
      surfaceStatic: '#171717',
      loaderForeground: '#3c3b3b',
      loaderBackground: '#131313',
      backdrop: 'rgba(255, 255, 255, 0.06)',
      backdropStrong: 'rgba(255, 255, 255, 0.12)',
      errorBackground: '#7F1D1D',
      warning: '#FFC563',
    });
  });
});

/** The values design approved for blink-wip#1871. A revert of the palette
 *  must fail here even when the derived expectations change with it. */
describe('palette contract', () => {
  it('paints static surfaces with the approved surfaceStatic', () => {
    expect(light.surfaceStatic).toBe('#F2F2F2');
    expect(dark.surfaceStatic).toBe('#171717');
  });

  it('keeps the darkened light textMuted', () => {
    expect(light.textMuted).toBe('#8C8C97');
  });

  it('dims behind modals and sheets with a black scrim in both modes', () => {
    expect(light.scrim).toBe('rgba(0, 0, 0, 0.5)');
    expect(dark.scrim).toBe('rgba(0, 0, 0, 0.5)');
  });

  // blink-wip#2352: one red in both modes; errorBackground keeps its per-mode tint
  it('paints errors with the approved #FF5B5B in both modes', () => {
    expect(light.error).toBe('#FF5B5B');
    expect(dark.error).toBe('#FF5B5B');
    expect(light.red).toBe('#FF5B5B');
    expect(light.errorBackground).toBe('#FEE2E2');
    expect(dark.errorBackground).toBe('#7F1D1D');
  });
});
