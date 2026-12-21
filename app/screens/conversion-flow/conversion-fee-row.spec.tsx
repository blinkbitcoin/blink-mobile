import theme from '@app/rne-theme/theme';
import { ConversionFeeRow } from '@app/screens/conversion-flow/conversion-fee-row';
import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';
import type React from 'react';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      ConversionConfirmationScreen: {
        feeLabel: () => 'Conversion fee',
        feeError: () => "Couldn't fetch the conversion fee",
      },
    },
  }),
}));

const renderRow = async (props: React.ComponentProps<typeof ConversionFeeRow>) =>
  render(
    <ThemeProvider theme={theme}>
      <ConversionFeeRow {...props} />
    </ThemeProvider>,
  );

describe('ConversionFeeRow', () => {
  it('shows the loading spinner while the quote is being fetched', async () => {
    const rendered = await renderRow({
      feeText: '',
      isLoading: true,
      hasError: false,
    });

    expect(rendered.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(
      1,
    );
    expect(rendered.queryByText('Conversion fee')).toBeNull();
  });

  it('shows the fee value when the quote is ready', async () => {
    const { getByText, queryByText } = await renderRow({
      feeText: '$0.05',
      isLoading: false,
      hasError: false,
    });

    expect(getByText('Conversion fee')).toBeTruthy();
    expect(getByText('$0.05')).toBeTruthy();
    expect(queryByText("Couldn't fetch the conversion fee")).toBeNull();
  });

  it('swaps the fee value for an error message when hasError is true', async () => {
    const { getByText, queryByText } = await renderRow({
      feeText: '$0.05',
      isLoading: false,
      hasError: true,
    });

    expect(getByText("Couldn't fetch the conversion fee")).toBeTruthy();
    expect(queryByText('$0.05')).toBeNull();
  });
});
