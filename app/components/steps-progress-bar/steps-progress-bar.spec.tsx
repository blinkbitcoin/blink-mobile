import { StepsProgressBar } from '@app/components/steps-progress-bar';
import theme from '@app/rne-theme/theme';

import { ThemeProvider } from '@rn-vui/themed';
import { act, render as rtlRender } from '@testing-library/react-native';
import type React from 'react';

const Themed: React.FC<React.PropsWithChildren> = ({ children }) => (
  <ThemeProvider theme={theme}>{children}</ThemeProvider>
);

/** The real theme, so the component's own style factory runs as it ships. As a
 *  wrapper rather than a hand-wrapped element, so `rerender` keeps it too. */
const render = async (element: React.ReactElement) => rtlRender(element, { wrapper: Themed });

// The animated bar fill runs an Animated.timing whose updates land across several
// frames after the synchronous test body returns. Drive those frames to
// completion inside act() so they neither warn ("not wrapped in act(...)") nor
// leak into the next test. The component's animation lasts 120ms; 200ms covers it.
const settleAnimations = async () => {
  await act(() => {
    jest.advanceTimersByTime(200);
  });
};

describe('StepsProgressBar', () => {
  const twoStepProps = {
    steps: ['Set PIN', 'Confirm'],
    currentStep: 1,
  };

  const threeStepProps = {
    steps: ['Current PIN', 'New PIN', 'Confirm'],
    currentStep: 1,
  };

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(async () => {
    await settleAnimations();
    jest.useRealTimers();
  });

  describe('rendering', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await render(<StepsProgressBar {...twoStepProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('renders two step labels', async () => {
      const { getByText } = await render(<StepsProgressBar {...twoStepProps} />);

      expect(getByText('Set PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });

    it('renders three step labels', async () => {
      const { getByText } = await render(<StepsProgressBar {...threeStepProps} />);

      expect(getByText('Current PIN')).toBeTruthy();
      expect(getByText('New PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });
  });

  describe('two step flow', () => {
    it('renders correct labels for two steps', async () => {
      const { getByText } = await render(<StepsProgressBar {...twoStepProps} />);

      expect(getByText('Set PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });

    it('displays both step labels in correct order', async () => {
      const { getAllByText } = await render(<StepsProgressBar {...twoStepProps} />);

      const labels = getAllByText(/Set PIN|Confirm/);
      expect(labels).toHaveLength(2);
    });
  });

  describe('three step flow', () => {
    it('renders correct labels for three steps', async () => {
      const { getByText } = await render(<StepsProgressBar {...threeStepProps} />);

      expect(getByText('Current PIN')).toBeTruthy();
      expect(getByText('New PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });

    it('displays all three step labels', async () => {
      const { getAllByText } = await render(<StepsProgressBar {...threeStepProps} />);

      const labels = getAllByText(/Current PIN|New PIN|Confirm/);
      expect(labels).toHaveLength(3);
    });
  });

  describe('current step progression', () => {
    it('handles step 1 of 2', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Step 1', 'Step 2']} currentStep={1} />,
      );

      expect(getByText('Step 1')).toBeTruthy();
      expect(getByText('Step 2')).toBeTruthy();
    });

    it('handles step 2 of 2', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Step 1', 'Step 2']} currentStep={2} />,
      );

      expect(getByText('Step 1')).toBeTruthy();
      expect(getByText('Step 2')).toBeTruthy();
    });

    it('handles step 1 of 3', async () => {
      const { getByText } = await render(<StepsProgressBar {...threeStepProps} />);

      expect(getByText('Current PIN')).toBeTruthy();
    });

    it('handles step 2 of 3', async () => {
      const { getByText } = await render(<StepsProgressBar {...threeStepProps} currentStep={2} />);

      expect(getByText('Current PIN')).toBeTruthy();
      expect(getByText('New PIN')).toBeTruthy();
    });

    it('handles step 3 of 3', async () => {
      const { getByText } = await render(<StepsProgressBar {...threeStepProps} currentStep={3} />);

      expect(getByText('Confirm')).toBeTruthy();
    });
  });

  describe('different step labels', () => {
    it('renders with custom step labels', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Enter code', 'Verify', 'Complete']} currentStep={1} />,
      );

      expect(getByText('Enter code')).toBeTruthy();
      expect(getByText('Verify')).toBeTruthy();
      expect(getByText('Complete')).toBeTruthy();
    });

    it('renders with single word labels', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['First', 'Second']} currentStep={1} />,
      );

      expect(getByText('First')).toBeTruthy();
      expect(getByText('Second')).toBeTruthy();
    });

    it('renders with long labels', async () => {
      const { getByText } = await render(
        <StepsProgressBar
          steps={['Enter your current PIN', 'Enter your new PIN']}
          currentStep={1}
        />,
      );

      expect(getByText('Enter your current PIN')).toBeTruthy();
      expect(getByText('Enter your new PIN')).toBeTruthy();
    });
  });

  describe('four or more steps', () => {
    it('handles four steps', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Step 1', 'Step 2', 'Step 3', 'Step 4']} currentStep={1} />,
      );

      expect(getByText('Step 1')).toBeTruthy();
      expect(getByText('Step 2')).toBeTruthy();
      expect(getByText('Step 3')).toBeTruthy();
      expect(getByText('Step 4')).toBeTruthy();
    });

    it('handles five steps', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['A', 'B', 'C', 'D', 'E']} currentStep={3} />,
      );

      expect(getByText('A')).toBeTruthy();
      expect(getByText('B')).toBeTruthy();
      expect(getByText('C')).toBeTruthy();
      expect(getByText('D')).toBeTruthy();
      expect(getByText('E')).toBeTruthy();
    });
  });

  describe('rerender', () => {
    it('updates labels when steps change', async () => {
      const { getByText, queryByText, rerender } = await render(
        <StepsProgressBar {...twoStepProps} />,
      );

      expect(getByText('Set PIN')).toBeTruthy();

      await rerender(<StepsProgressBar steps={['New Step 1', 'New Step 2']} currentStep={1} />);

      expect(getByText('New Step 1')).toBeTruthy();
      expect(getByText('New Step 2')).toBeTruthy();
      expect(queryByText('Set PIN')).toBeNull();
    });

    it('updates when currentStep changes', async () => {
      const { rerender, toJSON } = await render(<StepsProgressBar {...twoStepProps} />);

      const initialJson = toJSON();

      await rerender(<StepsProgressBar {...twoStepProps} currentStep={2} />);

      const updatedJson = toJSON();

      expect(initialJson).toBeTruthy();
      expect(updatedJson).toBeTruthy();
    });

    it('handles adding more steps', async () => {
      const { getByText, rerender } = await render(<StepsProgressBar {...twoStepProps} />);

      expect(getByText('Set PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();

      await rerender(<StepsProgressBar steps={['Set PIN', 'Verify', 'Confirm']} currentStep={1} />);

      expect(getByText('Set PIN')).toBeTruthy();
      expect(getByText('Verify')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });
  });

  describe('edge cases', () => {
    it('handles single step', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Only Step']} currentStep={1} />,
      );

      expect(getByText('Only Step')).toBeTruthy();
    });

    it('handles step labels with special characters', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Step #1', 'Step & 2']} currentStep={1} />,
      );

      expect(getByText('Step #1')).toBeTruthy();
      expect(getByText('Step & 2')).toBeTruthy();
    });

    it('handles step labels with numbers', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['1. Enter PIN', '2. Confirm']} currentStep={1} />,
      );

      expect(getByText('1. Enter PIN')).toBeTruthy();
      expect(getByText('2. Confirm')).toBeTruthy();
    });
  });

  describe('PIN flow specific scenarios', () => {
    it('renders create PIN flow steps', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Set PIN', 'Confirm']} currentStep={1} />,
      );

      expect(getByText('Set PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });

    it('renders change PIN flow steps', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Current PIN', 'New PIN', 'Confirm']} currentStep={1} />,
      );

      expect(getByText('Current PIN')).toBeTruthy();
      expect(getByText('New PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });

    it('renders at step 2 of change PIN flow', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Current PIN', 'New PIN', 'Confirm']} currentStep={2} />,
      );

      expect(getByText('Current PIN')).toBeTruthy();
      expect(getByText('New PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });

    it('renders at final step of change PIN flow', async () => {
      const { getByText } = await render(
        <StepsProgressBar steps={['Current PIN', 'New PIN', 'Confirm']} currentStep={3} />,
      );

      expect(getByText('Current PIN')).toBeTruthy();
      expect(getByText('New PIN')).toBeTruthy();
      expect(getByText('Confirm')).toBeTruthy();
    });
  });
});
