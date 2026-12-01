import { testProps } from '@app/utils/testProps';

describe('testProps', () => {
  it('uses the id as both testID and accessibility label on an accessible element', () => {
    expect(testProps('send-button')).toEqual({
      testID: 'send-button',
      accessible: true,
      accessibilityLabel: 'send-button',
    });
  });

  it('returns a fresh object on every call', () => {
    const first = testProps('same');
    const second = testProps('same');

    expect(first).not.toBe(second);
    expect(first).toEqual(second);
  });
});
