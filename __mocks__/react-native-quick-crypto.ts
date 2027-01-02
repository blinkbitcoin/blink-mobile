const mockCipher = {
  update: jest.fn().mockReturnValue(Buffer.from('encrypted')),
  final: jest.fn().mockReturnValue(Buffer.from('')),
  getAuthTag: jest.fn().mockReturnValue(Buffer.from('0123456789abcdef')),
};

const mockDecipher = {
  update: jest.fn().mockReturnValue(Buffer.from('decrypted')),
  final: jest.fn().mockReturnValue(Buffer.from('')),
  setAuthTag: jest.fn(),
};

export default {
  randomBytes: jest.fn((size: number) => Buffer.alloc(size, 0xab)),
  randomUUID: jest.fn(() => '00000000-0000-4000-8000-000000000000'),
  publicEncrypt: jest.fn().mockReturnValue(Buffer.from('rsa-encrypted-data')),
  createCipheriv: jest.fn().mockReturnValue(mockCipher),
  createDecipheriv: jest.fn().mockReturnValue(mockDecipher),
  pbkdf2Sync: jest.fn().mockReturnValue(Buffer.alloc(16, 0xcd)),
  constants: {
    RSA_PKCS1_OAEP_PADDING: 4,
  },
};

// Exported as `Buffer` under another local name: a local `Buffer` would shadow
// Node's global one, which this mock (and its own `from`) calls.
const CryptoBuffer = {
  from: jest.fn((input: string) => Buffer.from(input)),
};

export { CryptoBuffer as Buffer };
