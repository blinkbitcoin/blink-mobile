import { useTwoFactorFlowExit } from '@app/custodial/hooks/use-two-factor-flow-exit';
import {
  type TwoFactorFlowParams,
  TwoFactorPrompt,
  type TwoFactorPromptOrigin,
  TwoFactorTier,
} from '@app/types/two-factor-enforcement';
import { act, renderHook } from '@testing-library/react-native';

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
}));

const mockRegisterDismissal = jest.fn();
const mockEnforcement = {
  unmetTier: TwoFactorTier.Recommended as TwoFactorTier,
  hasAuthenticator: false,
  registerDismissal: mockRegisterDismissal,
};
jest.mock('@app/custodial/providers/two-factor-enforcement', () => ({
  useTwoFactorEnforcement: () => mockEnforcement,
}));

const MODAL_ORIGIN: TwoFactorPromptOrigin = { prompt: TwoFactorPrompt.SessionModal };

type ExitProps = { flowParams?: TwoFactorFlowParams };

const renderExit = (params?: TwoFactorFlowParams) =>
  renderHook(({ flowParams }: ExitProps) => useTwoFactorFlowExit(flowParams), {
    initialProps: { flowParams: params },
  });

describe('useTwoFactorFlowExit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnforcement.unmetTier = TwoFactorTier.Recommended;
    mockEnforcement.hasAuthenticator = false;
  });

  it('leaves as the dismissal of the prompt that opened the screen, at its tier', async () => {
    const { result } = await renderExit({ origin: MODAL_ORIGIN });

    await act(() => result.current.leave());

    expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Recommended, MODAL_ORIGIN);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('hands the provider a dismissal with no origin when the screen was opened without one', async () => {
    const { result } = await renderExit();

    await act(() => result.current.leave());

    expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Recommended, undefined);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  /** The setup is still up under the screen, and leaving it is what counts. */
  it('only goes back, charging nothing, when the screen was opened from the setup', async () => {
    const { result } = await renderExit({ isOpenedFromSetupScreen: true });

    await act(() => result.current.leave());

    expect(mockRegisterDismissal).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  /** The user opened the onboarding themselves, from the setup key screen the settings
   *  opened: no prompt is behind it to dismiss, and the setup key waits beneath. */
  it('only goes back, charging nothing, when the setup key screen opened it', async () => {
    const { result } = await renderExit({ isOpenedFromSetupKey: true });

    await act(() => result.current.leave());

    expect(mockRegisterDismissal).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  /** The user was not waving the prompt away: the registration never started. */
  it('only goes back, charging nothing, once the registration could not start', async () => {
    const { result, rerender } = await renderExit({ origin: MODAL_ORIGIN });

    await rerender({ flowParams: { origin: MODAL_ORIGIN, hasRegistrationFailedToStart: true } });
    await act(() => result.current.leave());

    expect(mockRegisterDismissal).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  /** A code the server accepted after its screen was left still adds the factor. */
  it('charges nothing once the account holds an authenticator', async () => {
    const { result, rerender } = await renderExit({ origin: MODAL_ORIGIN });

    mockEnforcement.hasAuthenticator = true;
    await rerender({ flowParams: { origin: MODAL_ORIGIN } });
    await act(() => result.current.leave());

    expect(mockRegisterDismissal).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('keeps the tier and the prompt it was opened for once the balance and the params move', async () => {
    const { result, rerender } = await renderExit({ origin: MODAL_ORIGIN });

    mockEnforcement.unmetTier = TwoFactorTier.Enforced;
    await rerender({ flowParams: { origin: { prompt: TwoFactorPrompt.HomeCard } } });
    await act(() => result.current.leave());

    expect(result.current.promptTier).toBe(TwoFactorTier.Recommended);
    expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Recommended, MODAL_ORIGIN);
  });
});
