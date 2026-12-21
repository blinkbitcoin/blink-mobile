import { formatPublicKey } from '@app/utils/format-public-key';

describe('formatPublicKey', () => {
  it('decodes JSON escape sequences such as an escaped newline', () => {
    expect(formatPublicKey('-----BEGIN KEY-----\\nabc\\n-----END KEY-----')).toBe(
      '-----BEGIN KEY-----\nabc\n-----END KEY-----',
    );
  });

  it('trims surrounding whitespace after decoding', () => {
    expect(formatPublicKey('  key\\n  ')).toBe('key');
  });

  it('returns an already plain key unchanged', () => {
    expect(formatPublicKey('plainkey')).toBe('plainkey');
  });

  it('falls back to replacing escaped newlines and dropping carriage returns when the key is not a valid JSON string', () => {
    // A real CRLF is a control character, so JSON.parse rejects it
    expect(formatPublicKey('line1\r\nline2\\nline3\r\n')).toBe('line1\nline2\nline3');
  });

  it('falls back when the key contains a double quote', () => {
    expect(formatPublicKey(' a"b\\nc ')).toBe('a"b\nc');
  });
});
