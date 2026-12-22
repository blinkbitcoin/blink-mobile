import { render, waitFor } from '@testing-library/react-native';
import { StartLoginMount } from './start-login-mount';

const mockSaveProfile = jest.fn();
const mockTakeStartLoginToken = jest.fn();
const mockReportError = jest.fn();

jest.mock('@app/hooks/use-save-session-profile', () => ({
  useSaveSessionProfile: () => ({ saveProfile: mockSaveProfile }),
}));
jest.mock('@app/config/start-login', () => ({
  takeStartLoginToken: () => mockTakeStartLoginToken(),
}));
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

describe('StartLoginMount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSaveProfile.mockResolvedValue(undefined);
  });

  it('saves the session profile of the account the app was started in', async () => {
    mockTakeStartLoginToken.mockReturnValueOnce('token-1').mockReturnValue(null);

    const { rerender } = await render(<StartLoginMount />);
    await rerender(<StartLoginMount />);

    expect(mockSaveProfile).toHaveBeenCalledTimes(1);
    expect(mockSaveProfile).toHaveBeenCalledWith('token-1');
  });

  it('does nothing on an ordinary start', async () => {
    mockTakeStartLoginToken.mockReturnValue(null);

    await render(<StartLoginMount />);

    expect(mockSaveProfile).not.toHaveBeenCalled();
  });

  it('reports a profile that could not be saved', async () => {
    const error = new Error('keystore');
    mockTakeStartLoginToken.mockReturnValueOnce('token-1').mockReturnValue(null);
    mockSaveProfile.mockRejectedValue(error);

    await render(<StartLoginMount />);

    await waitFor(() => expect(mockReportError).toHaveBeenCalledWith('start-login-profile', error));
  });
});
