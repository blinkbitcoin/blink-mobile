import { RestrictedRegionBody } from '@app/components/restricted-region/restricted-region-body';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { Text, type TextProps, ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';

loadLocale('en');
const LL = i18nObject('en');

const CALLER_STYLE = { color: '#123456' };

// The themed Text is typed as a union the query helper does not accept.
const ThemedText = Text as React.ComponentType<TextProps>;

const renderBody = (node: React.ReactElement) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">{node}</TypesafeI18n>
    </ThemeProvider>,
  );

describe('RestrictedRegionBody', () => {
  it('joins the two halves of the sanctions copy with a blank line', () => {
    const { getByText } = renderBody(<RestrictedRegionBody />);

    expect(
      getByText(`${LL.RestrictedRegion.body()}\n\n${LL.RestrictedRegion.bodyReturn()}`),
    ).toBeTruthy();
  });

  it('leaves the text type unset when none is given', () => {
    const view = renderBody(<RestrictedRegionBody />);

    expect(view.UNSAFE_getByType(ThemedText).props.type).toBeUndefined();
  });

  it("passes the caller's type and style through to the text", () => {
    const view = renderBody(<RestrictedRegionBody type="p2" style={CALLER_STYLE} />);

    expect(
      view.getByText(`${LL.RestrictedRegion.body()}\n\n${LL.RestrictedRegion.bodyReturn()}`),
    ).toHaveStyle({ color: '#123456' });
    expect(view.UNSAFE_getByType(ThemedText).props.type).toBe('p2');
  });
});
