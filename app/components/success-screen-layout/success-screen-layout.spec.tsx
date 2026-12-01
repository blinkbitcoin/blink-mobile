import { SuccessScreenLayout } from '@app/components/success-screen-layout';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text, View } from 'react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockOnComplete = jest.fn();

jest.mock('@app/components/success-animation/success-icon-animation', () => ({
  SuccessIconAnimation: ({ children }: { children: React.ReactNode }) => (
    <View testID="success-icon-animation">{children}</View>
  ),
}));

jest.mock('@app/components/success-animation/success-text-animation', () => ({
  CompletedTextAnimation: ({
    children,
    onComplete,
  }: {
    children: React.ReactNode;
    onComplete?: () => void;
  }) => {
    if (onComplete) onComplete();
    return <View testID="completed-text-animation">{children}</View>;
  },
}));

describe('SuccessScreenLayout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders children inside text animation', async () => {
    const { getByText, getByTestId } = await render(
      <ContextForScreen>
        <SuccessScreenLayout>
          <Text>Success message</Text>
        </SuccessScreenLayout>
      </ContextForScreen>,
    );

    expect(getByTestId('completed-text-animation')).toBeTruthy();
    expect(getByText('Success message')).toBeTruthy();
  });

  it('renders icon inside icon animation', async () => {
    const { getByTestId } = await render(
      <ContextForScreen>
        <SuccessScreenLayout>
          <Text>Done</Text>
        </SuccessScreenLayout>
      </ContextForScreen>,
    );

    expect(getByTestId('success-icon-animation')).toBeTruthy();
  });

  it('renders footer when provided', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <SuccessScreenLayout footer={<Text>Go home</Text>}>
          <Text>Done</Text>
        </SuccessScreenLayout>
      </ContextForScreen>,
    );

    expect(getByText('Go home')).toBeTruthy();
  });

  it('does not render footer when not provided', async () => {
    const { queryByText } = await render(
      <ContextForScreen>
        <SuccessScreenLayout>
          <Text>Done</Text>
        </SuccessScreenLayout>
      </ContextForScreen>,
    );

    expect(queryByText('Go home')).toBeNull();
  });

  it('calls onAnimationComplete when animation finishes', async () => {
    await render(
      <ContextForScreen>
        <SuccessScreenLayout onAnimationComplete={mockOnComplete}>
          <Text>Done</Text>
        </SuccessScreenLayout>
      </ContextForScreen>,
    );

    expect(mockOnComplete).toHaveBeenCalledTimes(1);
  });

  it('does not call onAnimationComplete when not provided', async () => {
    await render(
      <ContextForScreen>
        <SuccessScreenLayout>
          <Text>Done</Text>
        </SuccessScreenLayout>
      </ContextForScreen>,
    );

    expect(mockOnComplete).not.toHaveBeenCalled();
  });
});
