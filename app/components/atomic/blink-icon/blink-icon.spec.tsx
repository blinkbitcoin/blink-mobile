import {
  BlinkIcon,
  circleDiameterThatContainsSquare,
  ICON_SIZES,
  IconNames,
  type IconNamesType,
  icons,
} from '@app/components/atomic/blink-icon';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

// Phosphor icons are composite components that turn size/weight into SVG
// geometry, so stand each one in with a host element carrying the props
// BlinkIcon handed it. Custom SVG icons are already stubbed to host elements.
jest.mock('phosphor-react-native', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual<Record<string, unknown>>('phosphor-react-native');
  return Object.fromEntries(
    Object.keys(actual).map((key) => [
      key,
      (props: Record<string, unknown>) => ReactActual.createElement('PhosphorIcon', props),
    ]),
  );
});

const renderWithTheme = async (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

// Props BlinkIcon handed to the icon component it picked (the outermost element
// carrying the icon testID).
const iconProps = (view: Awaited<ReturnType<typeof render>>, name: string) =>
  view.container.queryAll((node) => node.props.testID === `icon-${name}`)[0].props;

const rootStyle = (view: Awaited<ReturnType<typeof render>>) => {
  const json = view.toJSON();
  if (!json || Array.isArray(json)) throw new Error('expected a single root element');
  return StyleSheet.flatten(json.props.style);
};

const marginStyle = { margin: 3 };

const lightBlack = theme.lightColors?.textOnBackground;

describe('circleDiameterThatContainsSquare', () => {
  it("rounds the square's diagonal", () => {
    expect(circleDiameterThatContainsSquare(24)).toBe(34);
    expect(circleDiameterThatContainsSquare(10)).toBe(14);
  });
});

describe('icon registry', () => {
  it('exposes both phosphor and custom SVG names', () => {
    expect(IconNames).toEqual(Object.keys(icons));
    expect(IconNames).toEqual(expect.arrayContaining(['info', 'limits', 'close']));
  });

  it('maps size variants to pixel sizes', () => {
    expect(ICON_SIZES).toEqual({ sm: 16, md: 24, lg: 32, xl: 48 });
  });
});

describe('BlinkIcon', () => {
  // The a11y/accessible-name lint rule asks every icon for a name or a decorative mark.
  describe('accessibility', () => {
    it('makes a labelled icon an image a screen reader stops on', async () => {
      const view = await renderWithTheme(
        <BlinkIcon name="payment-success" size={24} accessibilityLabel="Paid" />,
      );

      expect(view.getByLabelText('Paid')).toBe(
        view.container.queryAll((node) => node.props.testID === 'icon-payment-success')[0],
      );
      expect(iconProps(view, 'payment-success')).toMatchObject({
        accessible: true,
        accessibilityRole: 'image',
      });
    });

    it('lets a labelled icon still opt out of being a stop', async () => {
      const view = await renderWithTheme(
        <BlinkIcon name="info" size={24} accessibilityLabel="Info" accessible={false} />,
      );

      expect(iconProps(view, 'info')).toMatchObject({
        accessible: false,
        accessibilityLabel: 'Info',
      });
    });

    it('passes a decorative mark through, with no name or role', async () => {
      const view = await renderWithTheme(
        <BlinkIcon name="info" size={24} accessible={false} importantForAccessibility="no" />,
      );

      const props = iconProps(view, 'info');
      expect(props).toMatchObject({ accessible: false, importantForAccessibility: 'no' });
      expect(props.accessibilityLabel).toBeUndefined();
      expect(props.accessibilityRole).toBeUndefined();
    });

    it('marks the background container, which is what a screen reader meets', async () => {
      const view = await renderWithTheme(
        <BlinkIcon name="info" size={24} backgroundColor="red" accessibilityLabel="Info" />,
      );

      expect(view.getByLabelText('Info').props.style).toBeDefined();
      expect(iconProps(view, 'info').accessibilityLabel).toBeUndefined();
    });
  });

  it('returns null for an unmapped icon name instead of rendering undefined', async () => {
    const { toJSON } = await renderWithTheme(
      <BlinkIcon name={'warning-with_background' as IconNamesType} size={24} />,
    );

    expect(toJSON()).toBeNull();
  });

  describe('phosphor icons', () => {
    it('renders with a numeric size, the theme black and regular weight', async () => {
      const view = await renderWithTheme(<BlinkIcon name="info" size={24} />);

      expect(iconProps(view, 'info')).toMatchObject({
        size: 24,
        color: lightBlack,
        weight: 'regular',
        style: [undefined, { opacity: 1 }],
      });
    });

    it('passes a custom color, opacity, weight and style', async () => {
      const style = { margin: 2 };
      const view = await renderWithTheme(
        <BlinkIcon name="info" size={24} color="blue" opacity={0.5} weight="bold" style={style} />,
      );

      expect(iconProps(view, 'info')).toMatchObject({
        size: 24,
        color: 'blue',
        weight: 'bold',
        style: [style, { opacity: 0.5 }],
      });
    });

    it('renders the card icon', async () => {
      const { getByTestId } = await renderWithTheme(<BlinkIcon name="card" size={17} />);

      expect(getByTestId('icon-card')).toBeTruthy();
    });

    it('resolves a size variant', async () => {
      const view = await renderWithTheme(<BlinkIcon name="info" sizeVariant="lg" />);

      expect(iconProps(view, 'info').size).toBe(32);
    });

    it('uses the larger of width and height', async () => {
      const view = await renderWithTheme(<BlinkIcon name="info" width={10} height={18} />);

      expect(iconProps(view, 'info').size).toBe(18);
    });

    it('falls back to zero for a missing width or height', async () => {
      const onlyWidth = { width: 12 } as unknown as { width: number; height: number };
      const onlyHeight = { height: 9 } as unknown as { width: number; height: number };

      expect(
        iconProps(await renderWithTheme(<BlinkIcon name="info" {...onlyWidth} />), 'info').size,
      ).toBe(12);
      expect(
        iconProps(await renderWithTheme(<BlinkIcon name="info" {...onlyHeight} />), 'info').size,
      ).toBe(9);
    });

    it('renders inside a circular background container sized to contain the icon', async () => {
      const view = await renderWithTheme(
        <BlinkIcon name="info" size={24} backgroundColor="red" style={marginStyle} />,
      );

      expect(rootStyle(view)).toEqual({
        margin: 3,
        opacity: 1,
        backgroundColor: 'red',
        borderRadius: 17,
        width: 34,
        height: 34,
        alignItems: 'center',
        justifyContent: 'center',
      });
      expect(iconProps(view, 'info')).toMatchObject({
        size: 24,
        color: lightBlack,
        weight: 'regular',
      });
    });

    it('uses an explicit container size and opacity for the background container', async () => {
      const view = await renderWithTheme(
        <BlinkIcon name="info" size={24} backgroundColor="red" containerSize={50} opacity={0.4} />,
      );

      expect(rootStyle(view)).toMatchObject({
        opacity: 0.4,
        borderRadius: 25,
        width: 50,
        height: 50,
      });
    });
  });

  describe('custom SVG icons', () => {
    it('renders with a numeric size', async () => {
      const view = await renderWithTheme(<BlinkIcon name="warning-with-background" size={24} />);

      expect(iconProps(view, 'warning-with-background')).toMatchObject({
        opacity: 1,
        width: 24,
        height: 24,
        color: lightBlack,
        style: undefined,
      });
    });

    it('passes color, opacity and style through', async () => {
      const style = { margin: 1 };
      const view = await renderWithTheme(
        <BlinkIcon name="limits" size={20} color="green" opacity={0.3} style={style} />,
      );

      expect(iconProps(view, 'limits')).toMatchObject({
        opacity: 0.3,
        width: 20,
        height: 20,
        color: 'green',
        style,
      });
    });

    it('keeps explicit width and height separately', async () => {
      const view = await renderWithTheme(
        <BlinkIcon name="warning-with-background" width={24} height={12} />,
      );

      expect(iconProps(view, 'warning-with-background')).toMatchObject({
        width: 24,
        height: 12,
      });
    });

    it('sizes a size variant icon without explicit dimensions from the variant', async () => {
      // Width and height fall back to the resolved size, so a size variant alone
      // does not leave the SVG at zero pixels.
      const view = await renderWithTheme(<BlinkIcon name="spinner" sizeVariant="md" />);

      expect(iconProps(view, 'spinner')).toMatchObject({
        width: 24,
        height: 24,
      });
    });

    it('renders inside a background container using the resolved size', async () => {
      const view = await renderWithTheme(
        <BlinkIcon name="warning-with-background" sizeVariant="sm" backgroundColor="red" />,
      );

      expect(rootStyle(view)).toMatchObject({
        backgroundColor: 'red',
        width: 23,
        height: 23,
      });
      expect(iconProps(view, 'warning-with-background')).toMatchObject({
        width: 16,
        height: 16,
        color: lightBlack,
      });
    });

    it.each(['limits', 'spinner', 'magic-wand', 'sunglasses'] as const)(
      'renders the %s icon',
      async (name) => {
        const view = await renderWithTheme(<BlinkIcon name={name} size={24} />);

        expect(iconProps(view, name).width).toBe(24);
      },
    );
  });

  describe('prop fallbacks', () => {
    // The size and colour props overlap deliberately; each fallback below is a
    // combination real call sites use.
    it('falls back to the theme colour when none is given', async () => {
      const { getByTestId } = await renderWithTheme(<BlinkIcon name="info" size={24} />);

      expect(getByTestId('icon-info').props.color).toBe(theme.lightColors?.textOnBackground);
    });

    it('takes its size from width and height when size is absent', async () => {
      expect(
        (await renderWithTheme(<BlinkIcon name="info" width={30} height={18} />)).toJSON(),
      ).not.toBeNull();
    });

    it('accepts a non-default phosphor weight', async () => {
      expect(
        (await renderWithTheme(<BlinkIcon name="info" size={24} weight="bold" />)).toJSON(),
      ).not.toBeNull();
    });

    it('gives a custom svg its width and height separately', async () => {
      const { getByTestId } = await renderWithTheme(
        <BlinkIcon name="emergency-kit" width={30} height={18} />,
      );

      expect(getByTestId('icon-emergency-kit').props.width).toBe(30);
      expect(getByTestId('icon-emergency-kit').props.height).toBe(18);
    });

    /** width and height default to 0, so a custom svg sized only by variant
     *  would render at zero pixels - invisible, with no error to notice. */
    it('sizes a custom svg from its size variant', async () => {
      const { getByTestId } = await renderWithTheme(
        <BlinkIcon name="emergency-kit" sizeVariant="lg" />,
      );

      const icon = getByTestId('icon-emergency-kit');
      expect(icon.props.width).toBeGreaterThan(0);
      expect(icon.props.width).toBe(icon.props.height);
    });

    it('sizes a custom svg from a numeric size', async () => {
      const { getByTestId } = await renderWithTheme(<BlinkIcon name="emergency-kit" size={40} />);

      expect(getByTestId('icon-emergency-kit').props.width).toBe(40);
      expect(getByTestId('icon-emergency-kit').props.height).toBe(40);
    });

    it('renders a custom svg inside a background container with a fixed container size', async () => {
      expect(
        (
          await renderWithTheme(
            <BlinkIcon
              name="emergency-kit"
              size={24}
              backgroundColor="red"
              containerSize={60}
              opacity={0.4}
            />,
          )
        ).toJSON(),
      ).not.toBeNull();
    });

    it('renders a phosphor icon inside a background container with a fixed container size', async () => {
      expect(
        (
          await renderWithTheme(
            <BlinkIcon
              name="info"
              size={24}
              backgroundColor="red"
              containerSize={60}
              opacity={0.4}
            />,
          )
        ).toJSON(),
      ).not.toBeNull();
    });
  });

  describe('background container', () => {
    const container = async (ui: React.ReactElement) => {
      const json = (await renderWithTheme(ui)).toJSON();
      if (!json || Array.isArray(json)) throw new Error('expected a single root element');
      return json;
    };
    const containerStyle = async (ui: React.ReactElement) =>
      StyleSheet.flatten((await container(ui)).props.style);

    /** An iconOnly button's container is transparent at rest. Fabric flattens
     *  that view away, and the Android view it creates on press, once the
     *  background turns grey, has no border radius: the highlight is a square. */
    it('keeps a transparent phosphor container as a native view', async () => {
      expect(
        (await container(<BlinkIcon name="menu" size={24} backgroundColor="transparent" />)).props
          .collapsable,
      ).toBe(false);
    });

    it('keeps a transparent custom svg container as a native view', async () => {
      expect(
        (
          await container(
            <BlinkIcon name="warning-with-background" size={24} backgroundColor="transparent" />,
          )
        ).props.collapsable,
      ).toBe(false);
    });

    it("rounds a phosphor icon's container to a circle", async () => {
      const style = await containerStyle(
        <BlinkIcon name="menu" size={24} backgroundColor="red" opacity={0.7} />,
      );

      expect(style.borderRadius).toBe(style.width / 2);
    });

    it("rounds a custom svg's container to a circle", async () => {
      const style = await containerStyle(
        <BlinkIcon name="warning-with-background" size={24} backgroundColor="red" />,
      );

      expect(style.borderRadius).toBe(style.width / 2);
    });

    it('rounds a fixed-size container to a circle', async () => {
      const style = await containerStyle(
        <BlinkIcon name="info" size={24} backgroundColor="red" containerSize={60} />,
      );

      expect(style).toMatchObject({ width: 60, height: 60, borderRadius: 30 });
    });
  });
});
