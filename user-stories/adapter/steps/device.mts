// What only a physical device can do: the camera behind the scanner (the app map's
// scanner). Scenarios using these steps compile with a `device` tag and run only when a
// physical device is attached.
import { device, Given } from '../../../tools/story-contract/src/dsl/index.mts';

export default [
  Given('the scanner is open', ({ navigateTo }) => navigateTo('scanner'), {
    requires: [device('camera')],
  }),
];
