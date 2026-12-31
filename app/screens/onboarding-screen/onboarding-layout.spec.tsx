import theme from '@app/rne-theme/theme';
import {
  OnboardingLayout,
  type OnboardingLayoutProps,
} from '@app/screens/onboarding-screen/onboarding-layout';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockOnPrimary = jest.fn();
const mockOnSecondary = jest.fn();

const baseProps: OnboardingLayoutProps = {
  title: 'Example Title',
  descriptions: ['Example Description 1', 'Example Description 2', 'Example Description 3'],
  iconName: 'rank',
  primaryLabel: 'Example Primary',
  secondaryLabel: 'Example Secondary',
  onPrimaryAction: mockOnPrimary,
  onSecondaryAction: mockOnSecondary,
};

describe('OnboardingLayout', () => {
  const renderComponent = async (props: Partial<OnboardingLayoutProps> = {}) => {
    return render(
      <ContextForScreen>
        <ThemeProvider theme={theme}>
          <OnboardingLayout {...baseProps} {...props} />
        </ThemeProvider>
      </ContextForScreen>,
    );
  };

  it('Shows title and all description lines', async () => {
    await renderComponent();
    expect(screen.getByText('Example Title')).toBeTruthy();
    expect(screen.getByText('Example Description 1')).toBeTruthy();
    expect(screen.getByText('Example Description 2')).toBeTruthy();
    expect(screen.getByText('Example Description 3')).toBeTruthy();
  });

  it('Triggers primary button action', async () => {
    await renderComponent();
    await fireEvent.press(screen.getByText('Example Primary'));
    expect(mockOnPrimary).toHaveBeenCalled();
  });

  it('Triggers secondary button action', async () => {
    await renderComponent();
    await fireEvent.press(screen.getByText('Example Secondary'));
    expect(mockOnSecondary).toHaveBeenCalled();
  });

  it('Renders optional custom content', async () => {
    await renderComponent({
      customContent: <Text testID="custom-text">Example Extra Info</Text>,
    });
    expect(screen.getByTestId('custom-text')).toBeTruthy();
    expect(screen.getByText('Example Extra Info')).toBeTruthy();
  });

  it('Does not show secondary button if label and handler are missing', async () => {
    await renderComponent({ secondaryLabel: undefined, onSecondaryAction: undefined });
    expect(screen.queryByText('Example Secondary')).toBeNull();
  });

  it('Renders icon when iconName is provided', async () => {
    await renderComponent();
    expect(screen.getByTestId('icon-rank')).toBeTruthy();
  });
});
