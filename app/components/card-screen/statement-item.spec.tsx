import { StatementItem } from '@app/components/card-screen';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

loadLocale('en');

const inTheApp = (component: React.ReactElement) => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">{component}</TypesafeI18n>
  </ThemeProvider>
);

const renderWithTheme = async (component: React.ReactElement) => {
  return render(inTheApp(component));
};

describe('StatementItem', () => {
  const mockOnDownload = jest.fn();

  const defaultProps = {
    title: 'July 2025',
    subtitle1: 'Jul 1 - Jul 30, 2025',
    subtitle2: '5 transactions, $121.00 spent',
    onDownload: mockOnDownload,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await renderWithTheme(<StatementItem {...defaultProps} />);
      expect(toJSON()).toBeTruthy();
    });

    it('displays title correctly', async () => {
      const { getByText } = await renderWithTheme(<StatementItem {...defaultProps} />);
      expect(getByText('July 2025')).toBeTruthy();
    });

    it('displays subtitle1 correctly', async () => {
      const { getByText } = await renderWithTheme(<StatementItem {...defaultProps} />);
      expect(getByText('Jul 1 - Jul 30, 2025')).toBeTruthy();
    });

    it('displays subtitle2 correctly', async () => {
      const { getByText } = await renderWithTheme(<StatementItem {...defaultProps} />);
      expect(getByText('5 transactions, $121.00 spent')).toBeTruthy();
    });

    it('renders without subtitle1', async () => {
      const { getByText, queryByText } = await renderWithTheme(
        <StatementItem
          title="August 2025"
          subtitle2="3 transactions"
          onDownload={mockOnDownload}
        />,
      );
      expect(getByText('August 2025')).toBeTruthy();
      expect(getByText('3 transactions')).toBeTruthy();
      expect(queryByText('Jul 1 - Jul 30, 2025')).toBeNull();
    });

    it('renders without subtitle2', async () => {
      const { getByText, queryByText } = await renderWithTheme(
        <StatementItem
          title="August 2025"
          subtitle1="Aug 1 - Aug 30, 2025"
          onDownload={mockOnDownload}
        />,
      );
      expect(getByText('August 2025')).toBeTruthy();
      expect(getByText('Aug 1 - Aug 30, 2025')).toBeTruthy();
      expect(queryByText('5 transactions')).toBeNull();
    });

    it('renders with only title', async () => {
      const { getByText } = await renderWithTheme(
        <StatementItem title="September 2025" onDownload={mockOnDownload} />,
      );
      expect(getByText('September 2025')).toBeTruthy();
    });
  });

  describe('download state', () => {
    it('renders with isDownloaded false by default', async () => {
      const { toJSON } = await renderWithTheme(<StatementItem {...defaultProps} />);
      expect(toJSON()).toBeTruthy();
    });

    it('renders with isDownloaded true', async () => {
      const { toJSON } = await renderWithTheme(
        <StatementItem {...defaultProps} isDownloaded={true} />,
      );
      expect(toJSON()).toBeTruthy();
    });

    it('renders with isDownloaded false', async () => {
      const { toJSON } = await renderWithTheme(
        <StatementItem {...defaultProps} isDownloaded={false} />,
      );
      expect(toJSON()).toBeTruthy();
    });
  });

  describe('interaction', () => {
    it('calls onDownload when download button is pressed', async () => {
      const { getByTestId } = await renderWithTheme(<StatementItem {...defaultProps} />);

      const downloadButton = getByTestId('statement-download-button');
      await fireEvent.press(downloadButton);

      expect(mockOnDownload).toHaveBeenCalledTimes(1);
    });

    it('calls onDownload multiple times when pressed multiple times', async () => {
      const { getByTestId } = await renderWithTheme(<StatementItem {...defaultProps} />);

      const downloadButton = getByTestId('statement-download-button');
      await fireEvent.press(downloadButton);
      await fireEvent.press(downloadButton);
      await fireEvent.press(downloadButton);

      expect(mockOnDownload).toHaveBeenCalledTimes(3);
    });
  });

  describe('different content', () => {
    it('renders with current statement content', async () => {
      const { getByText } = await renderWithTheme(
        <StatementItem
          title="August 2025"
          subtitle1="Spent $1,021.00"
          onDownload={mockOnDownload}
        />,
      );
      expect(getByText('August 2025')).toBeTruthy();
      expect(getByText('Spent $1,021.00')).toBeTruthy();
    });

    it('renders with past statement content', async () => {
      const { getByText } = await renderWithTheme(
        <StatementItem
          title="June 2025"
          subtitle1="Jun 1 - Jun 30, 2025"
          subtitle2="10 transactions, $500.00 spent"
          onDownload={mockOnDownload}
          isDownloaded={true}
        />,
      );
      expect(getByText('June 2025')).toBeTruthy();
      expect(getByText('Jun 1 - Jun 30, 2025')).toBeTruthy();
      expect(getByText('10 transactions, $500.00 spent')).toBeTruthy();
    });
  });

  describe('download icon opacity', () => {
    const iconOpacity = (ui: Awaited<ReturnType<typeof renderWithTheme>>) =>
      (
        StyleSheet.flatten(ui.getByTestId('icon-download').props.style) as {
          opacity?: number;
        }
      ).opacity;

    it('shows the download icon fully opaque until downloaded', async () => {
      const ui = await renderWithTheme(<StatementItem {...defaultProps} />);

      expect(iconOpacity(ui)).toBe(1);
    });

    it('fades the download icon once pressed', async () => {
      const ui = await renderWithTheme(<StatementItem {...defaultProps} />);

      await fireEvent.press(ui.getByTestId('statement-download-button'));

      expect(iconOpacity(ui)).toBe(0.4);
    });

    it('starts faded when already downloaded', async () => {
      const ui = await renderWithTheme(<StatementItem {...defaultProps} isDownloaded={true} />);

      expect(iconOpacity(ui)).toBe(0.4);
    });

    it('keeps its own downloaded state when the isDownloaded prop changes later', async () => {
      // isDownloaded only seeds state, so a later prop change is ignored
      const ui = await renderWithTheme(<StatementItem {...defaultProps} />);

      await ui.rerender(inTheApp(<StatementItem {...defaultProps} isDownloaded={true} />));

      expect(iconOpacity(ui)).toBe(1);
    });
  });

  describe('without onDownload', () => {
    it('renders no download button', async () => {
      const { queryByTestId, queryByRole, getByText } = await renderWithTheme(
        <StatementItem title="Read only" />,
      );

      expect(getByText('Read only')).toBeTruthy();
      expect(queryByTestId('statement-download-button')).toBeNull();
      expect(queryByRole('button')).toBeNull();
    });

    it('still shows the document icon', async () => {
      const { getByTestId } = await renderWithTheme(<StatementItem title="Read only" />);

      expect(getByTestId('icon-document-outline')).toBeTruthy();
    });
  });

  describe('accessibility', () => {
    it('labels the download button', async () => {
      const { getByRole } = await renderWithTheme(<StatementItem {...defaultProps} />);

      expect(getByRole('button', { name: 'Download statement' })).toBeTruthy();
    });
  });
});
