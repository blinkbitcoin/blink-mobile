import { dark, light } from '@app/rne-theme/colors';
import { staticSurface } from '@app/rne-theme/surfaces';

describe('staticSurface', () => {
  it('paints a surface nobody can press with surfaceStatic, in both modes', () => {
    expect(staticSurface(light)).toEqual({ backgroundColor: light.surfaceStatic });
    expect(staticSurface(dark)).toEqual({ backgroundColor: dark.surfaceStatic });
  });

  it('never hands back the tappable fill', () => {
    expect(staticSurface(light).backgroundColor).not.toBe(light.surfaceInteractive);
    expect(staticSurface(dark).backgroundColor).not.toBe(dark.surfaceInteractive);
  });
});
