import { sanitizeTransactionNoteToSelf } from '@app/utils/transaction-note-to-self';
import { it } from '@jest/globals';

describe('sanitizeTransactionNoteToSelf', () => {
  it('trims the ends', async () => {
    expect(sanitizeTransactionNoteToSelf('  Rent  ')).toBe('Rent');
  });

  it('keeps a pasted note to self on one line', async () => {
    expect(sanitizeTransactionNoteToSelf('Rent\nfor\r\nMarch\tflat')).toBe('Rent for March flat');
  });

  it('drops invisible and direction-changing characters', async () => {
    expect(sanitizeTransactionNoteToSelf('Re\u200bnt \u202eexe.txt')).toBe('Rent exe.txt');
  });

  it('normalises accents to one form', async () => {
    // One precomposed é, so four characters, not five
    expect(sanitizeTransactionNoteToSelf('Cafe\u0301')).toBe('Café');
    expect(sanitizeTransactionNoteToSelf('Cafe\u0301')).toHaveLength(4);
  });

  it('keeps at most 140 characters, counting a character outside the BMP as one', async () => {
    const character = String.fromCodePoint(0x20000);
    expect(Array.from(sanitizeTransactionNoteToSelf(character.repeat(150)))).toHaveLength(140);
  });

  // Built from code points so formatting can't turn them into invisible characters.
  const zwj = String.fromCodePoint(0x200d);
  const vs16 = String.fromCodePoint(0xfe0f);
  const emoji = (...codePoints: number[]) => String.fromCodePoint(...codePoints);

  it.each([
    ['an emoji', emoji(0x1f355)],
    ['a text symbol shown as emoji', `${emoji(0x2764)}${vs16}`],
    ['a skin tone', emoji(0x1f44b, 0x1f3fd)],
    ['a ZWJ sequence', [0x1f468, 0x1f469, 0x1f467].map((c) => emoji(c)).join(zwj)],
    ['a rainbow flag', `${emoji(0x1f3f3)}${vs16}${zwj}${emoji(0x1f308)}`],
    ['a country flag', emoji(0x1f1f8, 0x1f1fb)],
    ['a subdivision flag', emoji(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)],
    ['a keycap', `1${vs16}${emoji(0x20e3)}`],
  ])('strips %s, leaving one space', (_, symbol) => {
    expect(sanitizeTransactionNoteToSelf(`Rent ${symbol} March ${symbol}`)).toBe('Rent March');
  });

  it('keeps symbols that are text by default', async () => {
    expect(sanitizeTransactionNoteToSelf('Rent © ™ #1')).toBe('Rent © ™ #1');
  });

  it('leaves nothing of a note that is only emoji', async () => {
    expect(sanitizeTransactionNoteToSelf(emoji(0x1f355, 0x1f355))).toBe('');
  });

  it('counts the length after stripping emoji', async () => {
    expect(sanitizeTransactionNoteToSelf(`${'a'.repeat(140)}${emoji(0x1f355)}`)).toBe(
      'a'.repeat(140),
    );
  });

  it('stores what the user wrote, unescaped', async () => {
    expect(sanitizeTransactionNoteToSelf('=SUM(A1)')).toBe('=SUM(A1)');
  });
});
