import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { standInFor } from './stand-ins.mts';

const web = import.meta.dirname;
const root = path.dirname(web);
const APP = `${root}/app/screens/home.tsx`;
const LIBRARY = `${root}/node_modules/react-native-svg/lib/index.js`;
const NAVIGATION = `${root}/node_modules/@react-navigation/native/lib/module/index.js`;
/** The stand-in's path from web/, or null. */
const given = (name: string, from = APP) => {
  const file = standInFor(name, from);
  return file === null ? null : path.relative(web, file);
};

describe('what stands in for a module', () => {
  const cases: [name: string, from: string, file: string | null][] = [
    // Only the app and its UI kit are told that this is Android.
    ['react-native', APP, 'page/react-native.app.ts'],
    ['react-native', `${root}/node_modules/@rn-vui/base/index.js`, 'page/react-native.app.ts'],
    ['react-native', LIBRARY, 'page/react-native.ts'],
    ['react-native-keychain', APP, 'phone/keychain.ts'],
    ['react-native-maps', APP, 'drawn/map.tsx'],
    ['fs', LIBRARY, 'phone/nothing.js'],
    ['react', APP, null],
    ['./button', APP, null],
    // React Native's own files, asked for by path.
    [
      'react-native/Libraries/Utilities/codegenNativeComponent',
      LIBRARY,
      'phone/native-component.tsx',
    ],
    ['react-native/Libraries/Image/AssetRegistry', LIBRARY, null],
    ['react-native/Libraries/Core/InitializeCore', LIBRARY, 'phone/nothing.js'],
    ['react-native/package.json', LIBRARY, null],
    // The stack of screens, its header and its links.
    ['../views/NativeStackView.js', LIBRARY, 'drawn/native-stack.tsx'],
    ['./views/NativeStackView', LIBRARY, 'drawn/native-stack.tsx'],
    ['./Header/getDefaultHeaderHeight.js', LIBRARY, 'drawn/header-height.ts'],
    ['./createReactDOMStyle.js', LIBRARY, 'drawn/style.ts'],
    ['./useLinking', APP, null],
  ];
  for (const [name, from, file] of cases)
    it(`${name} in ${path.relative(root, from)}: ${file ?? 'nothing'}`, () => {
      assert.equal(given(name, from), file);
    });

  it('gives a stand-in the library it stands in for', () => {
    const carousel = 'react-native-reanimated-carousel';
    assert.equal(given(carousel), 'drawn/carousel.tsx');
    const its = standInFor(carousel, `${web}/drawn/carousel.tsx`);
    assert.equal(its, `${root}/node_modules/${carousel}/src/index.tsx`);
    assert.equal(standInFor('react-native-keychain', `${web}/phone/keychain.ts`), null);
  });

  it('gives React Navigation its phone hooks, not its browser ones', () => {
    const hook = path.join(path.dirname(NAVIGATION), 'useBackButton.native.js');
    assert.equal(standInFor('./useBackButton.js', NAVIGATION), hook);
    assert.equal(standInFor('./useBackButton', NAVIGATION), hook);
  });
});
