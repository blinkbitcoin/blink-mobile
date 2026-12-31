import {
  SetUsernameError,
  validateUsername,
} from '@app/components/set-lightning-address-modal/username-validation';

describe('validateUsername', () => {
  it('rejects names shorter than 3 characters as too short', () => {
    expect(validateUsername('')).toEqual({
      valid: false,
      error: SetUsernameError.TOO_SHORT,
    });
    expect(validateUsername('ab')).toEqual({
      valid: false,
      error: SetUsernameError.TOO_SHORT,
    });
  });

  it('rejects names longer than 50 characters as too long', () => {
    expect(validateUsername('a'.repeat(51))).toEqual({
      valid: false,
      error: SetUsernameError.TOO_LONG,
    });
  });

  it('accepts names at the 3 and 50 character limits', () => {
    expect(validateUsername('abc')).toEqual({ valid: true });
    expect(validateUsername('a'.repeat(50))).toEqual({ valid: true });
  });

  it('accepts letters, digits and underscores in any case', () => {
    expect(validateUsername('Satoshi_Nakamoto21')).toEqual({ valid: true });
    expect(validateUsername('ab_2')).toEqual({ valid: true });
  });

  it.each([
    ['a disallowed character', 'ali-ce'],
    ['a space', 'ali ce'],
    ['a leading 1', '1alice'],
    ['a leading 3', '3alice'],
    ['a leading underscore', '_alice'],
    ['a bc1 prefix', 'bc1alice'],
    ['an uppercase BC1 prefix', 'BC1alice'],
    ['an lnbc1 prefix', 'lnbc1alice'],
    ['digits only', '2468'],
    ['digits and underscores only', '2_4_6'],
  ])('rejects a name with %s as an invalid character', (_label, name) => {
    expect(validateUsername(name)).toEqual({
      valid: false,
      error: SetUsernameError.INVALID_CHARACTER,
    });
  });

  it('checks length before characters', () => {
    expect(validateUsername('!!')).toEqual({
      valid: false,
      error: SetUsernameError.TOO_SHORT,
    });
    expect(validateUsername('!'.repeat(51))).toEqual({
      valid: false,
      error: SetUsernameError.TOO_LONG,
    });
  });

  it('exposes every error code as its own name', () => {
    expect(SetUsernameError).toEqual({
      TOO_SHORT: 'TOO_SHORT',
      TOO_LONG: 'TOO_LONG',
      INVALID_CHARACTER: 'INVALID_CHARACTER',
      SERVER_UNREACHABLE: 'SERVER_UNREACHABLE',
      ADDRESS_UNAVAILABLE: 'ADDRESS_UNAVAILABLE',
      UNKNOWN_ERROR: 'UNKNOWN_ERROR',
      BACKUP_REQUIRED: 'BACKUP_REQUIRED',
    });
  });
});
