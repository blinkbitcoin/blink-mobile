import { CardActivationStep } from '@app/graphql/generated';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardTopUpScreen } from '@app/screens/card-screen/activation/top-up-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { ContextForScreen } from '../../../../__tests__/screens/helper';

const mockComplete = jest.fn();
const mockUseCardActivation = jest.fn();
jest.mock('@app/hooks/use-card-activation', () => ({
  useCardActivation: (options: Record<string, unknown>) => mockUseCardActivation(options),
}));

const renderScreen = async () => {
  const screen = await render(
    <ContextForScreen>
      <CardTopUpScreen />
    </ContextForScreen>,
  );
  await act(async () => {});
  return screen;
};

describe('CardTopUpScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockUseCardActivation.mockReturnValue({ complete: mockComplete, isCompleting: false });
  });

  it('stands for the top-up step of the activation', async () => {
    await renderScreen();

    expect(mockUseCardActivation).toHaveBeenCalledWith({
      step: CardActivationStep.TopUp,
    });
  });

  it('offers adding funds now or later', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('Top-up your card')).toBeTruthy();
    expect(getByText('Add funds now, or later.')).toBeTruthy();
  });

  it('shows both ways to add funds as unavailable', async () => {
    const { getByLabelText } = await renderScreen();

    expect(getByLabelText('From your Bitcoin or Dollar Balance')).toBeDisabled();
    expect(getByLabelText('Deposit to your Card Balance')).toBeDisabled();
  });

  it('keeps Top-up now off, since no way can be chosen', async () => {
    const { getByRole } = await renderScreen();

    expect(getByRole('button', { name: 'Top-up now' })).toBeDisabled();
  });

  it('completes the activation when the member skips the top-up', async () => {
    const { getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Skip top-up'));
    });

    expect(mockComplete).toHaveBeenCalledTimes(1);
  });

  it('keeps the skip off until the activation has been read', async () => {
    mockUseCardActivation.mockReturnValue({
      complete: mockComplete,
      isCompleting: false,
      isWaiting: true,
    });
    const { getByRole, getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Skip top-up'));
    });

    expect(getByRole('button', { name: 'Skip top-up' })).toBeDisabled();
    expect(mockComplete).not.toHaveBeenCalled();
  });

  /** The step is completed only from a read that answered. */
  it('frees the skip once the activation read stalled, and only reads it again', async () => {
    const mockRetryRead = jest.fn();
    mockUseCardActivation.mockReturnValue({
      complete: mockComplete,
      isCompleting: false,
      isWaiting: true,
      isReadStalled: true,
      retryRead: mockRetryRead,
    });
    const { getByRole, getByText } = await renderScreen();

    expect(getByRole('button', { name: 'Skip top-up' })).not.toBeDisabled();
    await act(async () => {
      await fireEvent.press(getByText('Skip top-up'));
    });

    expect(mockRetryRead).toHaveBeenCalledTimes(1);
    expect(mockComplete).not.toHaveBeenCalled();
  });

  it('shows the completion running instead of the skip', async () => {
    mockUseCardActivation.mockReturnValue({ complete: mockComplete, isCompleting: true });
    const { queryByText } = await renderScreen();

    expect(queryByText('Skip top-up')).toBeNull();
  });
});
