export const generateSecureRandom = async (n: number) => crypto.getRandomValues(new Uint8Array(n));
