import { CurrencyPill } from '@app/components/atomic/currency-pill';
import { WalletCurrency } from '@app/graphql/generated';
import { fonts } from '@app/rne-theme/fonts';
import { fireEvent, render } from '@testing-library/react-native';
import type * as React from 'react';
import { Text as ReactNativeText, StyleSheet } from 'react-native';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        bitcoin: () => 'Bitcoin',
        dollar: () => 'Dollar',
        all: () => 'All',
        card: () => 'Card',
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
          backgroundDefault: 'backgroundDefault',
          textOnAccent: 'textOnAccent',
          surfaceInactive: 'surfaceInactive',
          staticWhite: 'staticWhite',
          accent: 'accent',
          staticSuccess: 'staticSuccess',
          textSecondary: 'textSecondary',
          textDisabled: 'textDisabled',
          neutral: 'neutral',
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
  it('renders BTC and USD labels by default', async () => {
    const { getByText } = await render(
      <>
        <CurrencyPill currency={WalletCurrency.Btc} />
        <CurrencyPill currency={WalletCurrency.Usd} />
      </>,
    );

    expect(getByText('Bitcoin')).toBeTruthy();
    expect(getByText('Dollar')).toBeTruthy();
  });

  it('renders custom label for ALL', async () => {
    const { getByText } = await render(<CurrencyPill currency={'ALL'} label="Todos" />);

    expect(getByText('Todos')).toBeTruthy();
  });

  it('keeps a multi-word label on one line, with no space to wrap at', async () => {
    const { getByText } = await render(<CurrencyPill currency={'ALL'} label="All accounts" />);

    // The default normalizer collapses whitespace, and \s matches U+00A0, so match exactly.
    const exact = { normalizer: (text: string) => text };
    expect(getByText(`All${String.fromCharCode(0xa0)}accounts`, exact)).toBeTruthy();
  });

  it('outlined variant renders with custom label', async () => {
    const { getByText } = await render(<CurrencyPill variant="outlined" label="USD" />);

    expect(getByText('USD')).toBeTruthy();
  });

  it('outlined variant renders without currency prop', async () => {
    const { getByText } = await render(<CurrencyPill variant="outlined" label="SAT" />);

    expect(getByText('SAT')).toBeTruthy();
  });

  it('outlined variant with BTC currency but label overrides', async () => {
    const { getByText, queryByText } = await render(
      <CurrencyPill currency={WalletCurrency.Btc} variant="outlined" label="Custom" />,
    );

    expect(getByText('Custom')).toBeTruthy();
    expect(queryByText('Bitcoin')).toBeNull();
  });

  it('outlined variant with no label renders empty text', async () => {
    const { getByText } = await render(<CurrencyPill variant="outlined" />);

    expect(getByText('')).toBeTruthy();
  });

  it('renders Card label for CARD currency', async () => {
    const { getByText } = await render(<CurrencyPill currency={'CARD'} />);

    expect(getByText('Card')).toBeTruthy();
  });
});

const customContainerStyle = { marginTop: 9 };

describe('CurrencyPill styling', () => {
  const hostViewOf = (view: Awaited<ReturnType<typeof render>>) => {
    const views = view.container.queryAll((node) => node.type === 'View');
    expect(views).toHaveLength(1);
    return views[0];
  };

  const styleOf = (view: Awaited<ReturnType<typeof render>>, text: string) => {
    const label = view.getByText(text);
    const container = hostViewOf(view);
    return {
      text: StyleSheet.flatten(label.props.style),
      container: StyleSheet.flatten(container.props.style),
    };
  };

  it('fills a highlighted BTC pill with the primary colour', async () => {
    const view = await render(<CurrencyPill currency={WalletCurrency.Btc} />);

    const { text, container } = styleOf(view, 'Bitcoin');
    expect(text).toEqual({ color: 'textOnAccent', fontSize: 14, fontFamily: fonts.bold });
    expect(container).toMatchObject({
      backgroundColor: 'accent',
      borderColor: 'transparent',
      minWidth: 40,
      minHeight: 20,
      paddingHorizontal: 8,
      paddingVertical: 7,
      borderWidth: 1,
    });
  });

  it('greys out a BTC pill that is not highlighted', async () => {
    const view = await render(<CurrencyPill currency={WalletCurrency.Btc} highlighted={false} />);

    const { text, container } = styleOf(view, 'Bitcoin');
    expect(text.color).toBe('staticWhite');
    expect(container.backgroundColor).toBe('surfaceInactive');
  });

  it('fills a highlighted USD pill with green', async () => {
    const view = await render(<CurrencyPill currency={WalletCurrency.Usd} />);

    const { text, container } = styleOf(view, 'Dollar');
    expect(text.color).toBe('staticWhite');
    expect(container.backgroundColor).toBe('staticSuccess');
  });

  it('greys out a USD pill that is not highlighted', async () => {
    const view = await render(<CurrencyPill currency={WalletCurrency.Usd} highlighted={false} />);

    const { text, container } = styleOf(view, 'Dollar');
    expect(text.color).toBe('staticWhite');
    expect(container.backgroundColor).toBe('surfaceInactive');
  });

  it('renders the translated All label as a primary outline', async () => {
    const view = await render(<CurrencyPill currency="ALL" />);

    const { text, container } = styleOf(view, 'All');
    expect(text.color).toBe('accent');
    expect(container).toMatchObject({
      backgroundColor: 'transparent',
      borderColor: 'accent',
    });
  });

  it('falls back to an untranslated ALL when no currency is given', async () => {
    const view = await render(<CurrencyPill />);

    expect(view.getByText('ALL')).toBeTruthy();
  });

  it('grows the minimum size for medium and large containers', async () => {
    const medium = styleOf(
      await render(<CurrencyPill currency={WalletCurrency.Btc} containerSize="medium" />),
      'Bitcoin',
    );
    const large = styleOf(
      await render(<CurrencyPill currency={WalletCurrency.Btc} containerSize="large" />),
      'Bitcoin',
    );

    expect(medium.container).toMatchObject({ minWidth: 60, minHeight: 30 });
    expect(large.container).toMatchObject({ minWidth: 80, minHeight: 40 });
  });

  it('applies the outlined layout and grey outline', async () => {
    const view = await render(<CurrencyPill variant="outlined" label="SAT" />);

    const { text, container } = styleOf(view, 'SAT');
    expect(text).toEqual({
      color: 'textSecondary',
      fontSize: 16,
      fontFamily: fonts.bold,
      lineHeight: 22,
    });
    expect(container).toMatchObject({
      backgroundColor: 'transparent',
      borderColor: 'textSecondary',
      minWidth: 52,
      paddingVertical: 4,
      paddingHorizontal: 11,
    });
  });

  it('merges a custom container style and forwards onLayout', async () => {
    const onLayout = jest.fn();
    const view = await render(
      <CurrencyPill
        currency={WalletCurrency.Btc}
        containerStyle={customContainerStyle}
        onLayout={onLayout}
      />,
    );

    expect(styleOf(view, 'Bitcoin').container.marginTop).toBe(9);

    const container = hostViewOf(view);
    const event = { nativeEvent: { layout: { width: 70 } } };
    await fireEvent(container, 'layout', event);
    expect(onLayout).toHaveBeenCalledWith(event);
  });
});
