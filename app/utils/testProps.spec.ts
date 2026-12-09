import { labelledTestProps, testProps } from '@app/utils/testProps';

describe('testProps', () => {
  it('sets only the test ID, so screen readers never read it out', () => {
    expect(testProps('send-button')).toEqual({ testID: 'send-button' });
  });

  it('returns a fresh object on every call', () => {
    const first = testProps('same');
    const second = testProps('same');

    expect(first).not.toBe(second);
    expect(first).toEqual(second);
  });
});

describe('labelledTestProps', () => {
  it('makes translated, visible text the test ID and the accessibility label', () => {
    expect(labelledTestProps('Send')).toEqual({
      testID: 'Send',
      accessible: true,
      accessibilityLabel: 'Send',
    });
  });
});
