// What only a physical device can do: the camera behind the scanner. Scenarios using these
// steps compile with a `device` tag and run only when a physical device is attached.
import { device, Given } from '../../../tools/story-contract/src/dsl/index.mts';
import { openScanner } from '../routes.mts';

export default [Given('the scanner is open', openScanner, { requires: [device('camera')] })];
