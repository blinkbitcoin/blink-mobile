import { CurrencyPill } from '@app/components/atomic/currency-pill';
import { WalletCurrency } from '@app/graphql/generated';
import { fireEvent, render } from '@testing-library/react-native';
import type * as React from 'react';
import { Text as ReactNativeText, StyleSheet, View } from 'react-native';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        bitcoin: () => 'Bitcoin',
        dollar: () => 'Dollar',
        all: () => 'All',
      },
    },
  }),
}));

jest.mock('@rn-vui/themed', () => {
  return {
    Text: (props: React.ComponentProps<typeof ReactNativeText>) => <ReactNativeText {...props} />,
    useTheme: () => ({
      theme: {
        colors: {
          white: 'white',
          _white: '_white',
          primary: 'primary',
          _green: '_green',
          grey1: 'grey1',
          grey3: 'grey3',
          transparent: 'transparent',
        },
      },
    }),
    // Runs the real style factory so the computed styles can be asserted.
    makeStyles: (factory: (theme: object, props: object) => object) => (props: object) =>
      factory({}, props),
  };
});

describe('CurrencyPill', () => {
  it('renders BTC and USD labels by default', () => {
    const { getByText } = render(
      <>
        <CurrencyPill currency={WalletCurrency.Btc} />
        <CurrencyPill currency={WalletCurrency.Usd} />
      </>,
    );

    expect(getByText('Bitcoin')).toBeTruthy();
    expect(getByText('Dollar')).toBeTruthy();
  });

  it('renders custom label for ALL', () => {
    const { getByText } = render(<CurrencyPill currency={'ALL'} label="Todos" />);

    expect(getByText('Todos')).toBeTruthy();
  });

  it('outlined variant renders with custom label', () => {
    const { getByText } = render(<CurrencyPill variant="outlined" label="USD" />);

    expect(getByText('USD')).toBeTruthy();
  });

  it('outlined variant renders without currency prop', () => {
    const { getByText } = render(<CurrencyPill variant="outlined" label="SAT" />);

    expect(getByText('SAT')).toBeTruthy();
  });

  it('outlined variant with BTC currency but label overrides', () => {
    const { getByText, queryByText } = render(
      <CurrencyPill currency={WalletCurrency.Btc} variant="outlined" label="Custom" />,
    );

    expect(getByText('Custom')).toBeTruthy();
    expect(queryByText('Bitcoin')).toBeNull();
  });

  it('outlined variant with no label renders empty text', () => {
    const { getByText } = render(<CurrencyPill variant="outlined" />);

    expect(getByText('')).toBeTruthy();
  });
});

const customContainerStyle = { marginTop: 9 };

describe('CurrencyPill styling', () => {
  const styleOf = (view: ReturnType<typeof render>, text: string) => {
    const label = view.getByText(text);
    const container = view.UNSAFE_getByType(View);
    return {
      text: StyleSheet.flatten(label.props.style),
      container: StyleSheet.flatten(container.props.style),
    };
  };

  it('fills a highlighted BTC pill with the primary colour', () => {
    const view = render(<CurrencyPill currency={WalletCurrency.Btc} />);

    const { text, container } = styleOf(view, 'Bitcoin');
    expect(text).toEqual({ color: 'white', fontSize: 14, fontWeight: 'bold' });
    expect(container).toMatchObject({
      backgroundColor: 'primary',
      borderColor: 'transparent',
      minWidth: 40,
      minHeight: 20,
      paddingHorizontal: 8,
      paddingVertical: 7,
      borderWidth: 1,
    });
  });

  it('greys out a BTC pill that is not highlighted', () => {
    const view = render(<CurrencyPill currency={WalletCurrency.Btc} highlighted={false} />);

    const { text, container } = styleOf(view, 'Bitcoin');
    expect(text.color).toBe('_white');
    expect(container.backgroundColor).toBe('grey3');
  });

  it('fills a highlighted USD pill with green', () => {
    const view = render(<CurrencyPill currency={WalletCurrency.Usd} />);

    const { text, container } = styleOf(view, 'Dollar');
    expect(text.color).toBe('_white');
    expect(container.backgroundColor).toBe('_green');
  });

  it('greys out a USD pill that is not highlighted', () => {
    const view = render(<CurrencyPill currency={WalletCurrency.Usd} highlighted={false} />);

    const { text, container } = styleOf(view, 'Dollar');
    expect(text.color).toBe('_white');
    expect(container.backgroundColor).toBe('grey3');
  });

  it('renders the translated All label as a primary outline', () => {
    const view = render(<CurrencyPill currency="ALL" />);

    const { text, container } = styleOf(view, 'All');
    expect(text.color).toBe('primary');
    expect(container).toMatchObject({
      backgroundColor: 'transparent',
      borderColor: 'primary',
    });
  });

  it('falls back to an untranslated ALL when no currency is given', () => {
    const view = render(<CurrencyPill />);

    expect(view.getByText('ALL')).toBeTruthy();
  });

  it('grows the minimum size for medium and large containers', () => {
    const medium = styleOf(
      render(<CurrencyPill currency={WalletCurrency.Btc} containerSize="medium" />),
      'Bitcoin',
    );
    const large = styleOf(
      render(<CurrencyPill currency={WalletCurrency.Btc} containerSize="large" />),
      'Bitcoin',
    );

    expect(medium.container).toMatchObject({ minWidth: 60, minHeight: 30 });
    expect(large.container).toMatchObject({ minWidth: 80, minHeight: 40 });
  });

  it('applies the outlined layout and grey outline', () => {
    const view = render(<CurrencyPill variant="outlined" label="SAT" />);

    const { text, container } = styleOf(view, 'SAT');
    expect(text).toEqual({
      color: 'grey1',
      fontSize: 16,
      fontWeight: '700',
      lineHeight: 22,
    });
    expect(container).toMatchObject({
      backgroundColor: 'transparent',
      borderColor: 'grey1',
      minWidth: 52,
      paddingVertical: 4,
      paddingHorizontal: 11,
    });
  });

  it('merges a custom container style and forwards onLayout', () => {
    const onLayout = jest.fn();
    const view = render(
      <CurrencyPill
        currency={WalletCurrency.Btc}
        containerStyle={customContainerStyle}
        onLayout={onLayout}
      />,
    );

    expect(styleOf(view, 'Bitcoin').container.marginTop).toBe(9);

    const container = view.UNSAFE_getByType(View);
    const event = { nativeEvent: { layout: { width: 70 } } };
    fireEvent(container, 'layout', event);
    expect(onLayout).toHaveBeenCalledWith(event);
  });
});
