import { RestrictedRegionBody } from '@app/components/restricted-region/restricted-region-body';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { type TextProps, ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';

loadLocale('en');
const LL = i18nObject('en');

const CALLER_STYLE = { color: '#123456' };

/** The real themed Text, recording the props it is rendered with: the type prop only
 *  shapes the style, so the host output does not carry it. */
const mockThemedTextProps = jest.fn<void, [TextProps]>();
jest.mock('@rn-vui/themed', () => {
  const actual = jest.requireActual<typeof import('@rn-vui/themed')>('@rn-vui/themed');
  const RealText = actual.Text as React.ComponentType<TextProps>;
  return {
    ...actual,
    Text: (props: TextProps) => {
      mockThemedTextProps(props);
      return <RealText {...props} />;
    },
  };
});

const lastThemedTextProps = (): TextProps => {
  const last = mockThemedTextProps.mock.lastCall;
  if (!last) throw new Error('the themed Text did not render');
  return last[0];
};

const renderBody = async (node: React.ReactElement) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">{node}</TypesafeI18n>
    </ThemeProvider>,
  );

describe('RestrictedRegionBody', () => {
  it('joins the two halves of the sanctions copy with a blank line', async () => {
    const { getByText } = await renderBody(<RestrictedRegionBody />);

    expect(
      getByText(`${LL.RestrictedRegion.body()}\n\n${LL.RestrictedRegion.bodyReturn()}`),
    ).toBeTruthy();
  });

  it('leaves the text type unset when none is given', async () => {
    await renderBody(<RestrictedRegionBody />);

    expect(lastThemedTextProps().type).toBeUndefined();
  });

  it("passes the caller's type and style through to the text", async () => {
    const view = await renderBody(<RestrictedRegionBody type="p2" style={CALLER_STYLE} />);

    expect(
      view.getByText(`${LL.RestrictedRegion.body()}\n\n${LL.RestrictedRegion.bodyReturn()}`),
    ).toHaveStyle({ color: '#123456' });
    expect(lastThemedTextProps().type).toBe('p2');
  });
});
