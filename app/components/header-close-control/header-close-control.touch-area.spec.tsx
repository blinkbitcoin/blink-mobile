import { headerCloseControlOptions } from '@app/components/header-close-control';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

/** The real button, where the sibling spec mocks it to read the props it is handed: what
 *  is pinned here is the box the button ends up drawing. */
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: { common: { close: () => 'Close' } } }),
}));

const renderCloseControl = async () => {
  const { headerRight } = headerCloseControlOptions();
  if (typeof headerRight !== 'function') {
    throw new Error('headerRight must be a render function');
  }
  return render(<ThemeProvider theme={theme}>{headerRight({ canGoBack: true })}</ThemeProvider>);
};

describe('headerCloseControlOptions touch area', () => {
  /** The native header item is sized to the button's margin box, and a touch outside it
   *  never reaches the button, so the whole 48dp box has to be footprint. The header
   *  insets its right item by 16, so 4 of padding on the right puts the circle 20dp from
   *  the edge and the left takes the rest of the box. */
  it('gives the close a 48dp box with no negative margin, its circle 20dp from the edge', async () => {
    const { getByTestId } = await renderCloseControl();

    const style = StyleSheet.flatten(getByTestId('close').props.style);
    expect(style).toMatchObject({
      width: 48,
      height: 48,
      paddingTop: 7,
      paddingBottom: 7,
      paddingRight: 4,
      paddingLeft: 10,
    });
    const margins = [style.marginTop, style.marginBottom, style.marginLeft, style.marginRight];
    expect(margins.filter((margin) => typeof margin === 'number' && margin < 0)).toEqual([]);
  });
});
