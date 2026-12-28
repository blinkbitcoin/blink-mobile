import assert from 'node:assert/strict';
import { it } from 'node:test';
import { withoutScreenReader } from './accessibility.ts';

it('has no screen reader on, and moves no field’s focus for one', async () => {
  let focused = false;
  const field = {
    focus: () => {
      focused = true;
    },
  };
  const web = {
    isScreenReaderEnabled: async () => true,
    isReduceMotionEnabled: async () => false,
    sendAccessibilityEvent: (node: typeof field) => node.focus(),
    setAccessibilityFocus: (node: typeof field) => node.focus(),
  };
  const info = withoutScreenReader(web);
  assert.equal(await info.isScreenReaderEnabled(), false);
  assert.equal(await info.isAccessibilityServiceEnabled(), false);
  info.sendAccessibilityEvent(field);
  info.setAccessibilityFocus(field);
  assert.equal(focused, false);
  assert.equal(await info.isReduceMotionEnabled(), false);
});
