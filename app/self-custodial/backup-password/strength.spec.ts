jest.mock('react-native-quick-crypto', () => ({
  __esModule: true,
  default: {
    randomBytes: (jest.requireActual('crypto') as typeof import('crypto')).randomBytes,
  },
}));

import { generateBackupPassword } from '@app/self-custodial/backup-password/generate';
import {
  assessPassword,
  MIN_BACKUP_PASSWORD_LENGTH,
  PasswordShortfall,
  PasswordStrength,
  preloadBackupPasswordChecker,
} from '@app/self-custodial/backup-password/strength';

const ofLength = (length: number): string => 'kX9#mQ2$vL7!pR4wZ8^n'.slice(0, length);

describe('assessPassword', () => {
  beforeAll(() => {
    preloadBackupPasswordChecker();
  });

  it('is null for an empty password', () => {
    expect(assessPassword('')).toBeNull();
  });

  it('needs 15 characters', () => {
    expect(MIN_BACKUP_PASSWORD_LENGTH).toBe(15);
  });

  describe('length levels', () => {
    it.each([1, 6, 11])('is Weak and too short at %i characters', (length) => {
      const assessment = assessPassword(ofLength(length));

      expect(assessment?.strength).toBe(PasswordStrength.Weak);
      expect(assessment?.shortfall).toBe(PasswordShortfall.TooShort);
      expect(assessment?.progress).toBeCloseTo(length / 36, 10);
    });

    it.each([
      [12, 0.417],
      [13, 0.5],
      [14, 0.583],
    ])('is Medium and too short at %i characters', (length, progress) => {
      const assessment = assessPassword(ofLength(length));

      expect(assessment?.strength).toBe(PasswordStrength.Medium);
      expect(assessment?.shortfall).toBe(PasswordShortfall.TooShort);
      expect(assessment?.progress).toBeCloseTo(progress, 3);
    });

    it('grows the meter with every character and never past its level', () => {
      const progress = Array.from(
        { length: 14 },
        (_, i) => assessPassword(ofLength(i + 1))?.progress ?? 0,
      );

      for (const [i, value] of progress.slice(1).entries()) {
        expect(value).toBeGreaterThan(progress[i]);
      }
      expect(progress[10]).toBeLessThanOrEqual(1 / 3);
      expect(progress[13]).toBeLessThan(2 / 3);
    });

    it('counts an emoji as one character', () => {
      expect(assessPassword('🔒'.repeat(11))?.strength).toBe(PasswordStrength.Weak);
    });
  });

  describe('15 characters or more', () => {
    it.each([
      'Barcelona2024!!',
      'qwertyuiopasdfgh',
      'aaaaaaaaaaaaaaaa',
      'password12345678',
      'contraseña segura',
      'correcthorsebatterystaple',
    ])('is Medium and guessable for %j', (password) => {
      expect(assessPassword(password)).toEqual({
        strength: PasswordStrength.Medium,
        shortfall: PasswordShortfall.Guessable,
        progress: 2 / 3,
      });
    });

    it.each([
      'kX9#mQ2$vL7!pR4w',
      'velvet lantern pebble harbor violin',
      'mi billetera segura 2024',
    ])('is Strong for %j', (password) => {
      expect(assessPassword(password)).toEqual({
        strength: PasswordStrength.Strong,
        shortfall: null,
        progress: 1,
      });
    });

    it("treats Blink's own words as guessable", () => {
      expect(assessPassword('blinkbitcoinwallet')?.shortfall).toBe(PasswordShortfall.Guessable);
    });

    it("treats the caller's words, such as the Lightning username, as guessable", () => {
      expect(assessPassword('zorblaxquimtev2024')?.strength).toBe(PasswordStrength.Strong);
      expect(assessPassword('zorblaxquimtev2024', ['zorblaxquimtev'])?.shortfall).toBe(
        PasswordShortfall.Guessable,
      );
    });

    it('always rates a generated password Strong', () => {
      Array.from({ length: 50 }, generateBackupPassword).forEach((password) => {
        expect(assessPassword(password)?.strength).toBe(PasswordStrength.Strong);
      });
    });

    it('estimates a very long password without a length limit', () => {
      expect(assessPassword('kX9#mQ2$vL7!pR4w'.repeat(40))?.strength).toBe(PasswordStrength.Strong);
    });
  });
});
