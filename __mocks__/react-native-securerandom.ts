import { randomBytes } from 'node:crypto';

export const generateSecureRandom = jest.fn(
  async (size: number) => new Uint8Array(randomBytes(size)),
);
