import { useLoginMethods } from '@app/screens/settings-screen/account/login-methods-hook';
import { renderHook } from '@testing-library/react-native';

const mockUseSettingsScreenQuery = jest.fn();
let mockIsAuthed = true;

jest.mock('@app/graphql/generated', () => ({
  useSettingsScreenQuery: (options: unknown) => mockUseSettingsScreenQuery(options),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

const withMe = (me: Record<string, unknown> | null) => ({ data: { me } });

describe('useLoginMethods', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthed = true;
  });

  it('queries with cache-and-network when authed', async () => {
    mockUseSettingsScreenQuery.mockReturnValue({ data: undefined });

    await renderHook(() => useLoginMethods());

    expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith({
      skip: false,
      fetchPolicy: 'cache-and-network',
    });
  });

  it('skips the query when not authed and reports loading with nothing verified', async () => {
    mockIsAuthed = false;
    mockUseSettingsScreenQuery.mockReturnValue({ data: undefined });

    const { result } = await renderHook(() => useLoginMethods());

    expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith({
      skip: true,
      fetchPolicy: 'cache-and-network',
    });
    expect(result.current).toEqual({
      loading: true,
      email: undefined,
      emailVerified: false,
      phone: undefined,
      phoneVerified: false,
      bothEmailAndPhoneVerified: false,
      hasAuthenticator: false,
    });
  });

  it('reports both methods verified when a verified email and a phone exist', async () => {
    mockUseSettingsScreenQuery.mockReturnValue(
      withMe({ email: { address: 'a@b.com', verified: true }, phone: '+50312345678' }),
    );

    const { result } = await renderHook(() => useLoginMethods());

    expect(result.current).toEqual({
      loading: false,
      email: 'a@b.com',
      emailVerified: true,
      phone: '+50312345678',
      phoneVerified: true,
      bothEmailAndPhoneVerified: true,
      hasAuthenticator: false,
    });
  });

  it('reports the authenticator when the account has one on', async () => {
    mockUseSettingsScreenQuery.mockReturnValue(withMe({ totpEnabled: true }));

    const { result } = await renderHook(() => useLoginMethods());

    expect(result.current.hasAuthenticator).toBe(true);
  });

  it('keeps an unverified email but marks it unverified', async () => {
    mockUseSettingsScreenQuery.mockReturnValue(
      withMe({ email: { address: 'a@b.com', verified: false }, phone: null }),
    );

    const { result } = await renderHook(() => useLoginMethods());

    expect(result.current.email).toBe('a@b.com');
    expect(result.current.emailVerified).toBe(false);
    expect(result.current.phone).toBeNull();
    expect(result.current.phoneVerified).toBe(false);
    expect(result.current.bothEmailAndPhoneVerified).toBe(false);
  });

  it('turns an empty email address into undefined and ignores its verified flag', async () => {
    mockUseSettingsScreenQuery.mockReturnValue(
      withMe({ email: { address: '', verified: true }, phone: '+1' }),
    );

    const { result } = await renderHook(() => useLoginMethods());

    expect(result.current.email).toBeUndefined();
    expect(result.current.emailVerified).toBe(false);
    expect(result.current.phoneVerified).toBe(true);
    expect(result.current.bothEmailAndPhoneVerified).toBe(false);
  });

  it('is not loading once data arrives, even with no user', async () => {
    mockUseSettingsScreenQuery.mockReturnValue(withMe(null));

    const { result } = await renderHook(() => useLoginMethods());

    expect(result.current.loading).toBe(false);
    expect(result.current.email).toBeUndefined();
    expect(result.current.phone).toBeUndefined();
  });
});
