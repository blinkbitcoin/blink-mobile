import { render } from '@testing-library/react-native';

import { MenuSelectItem } from './menu-select-item';

const label = { english: 'English' };

describe('MenuSelectItem', () => {
  it('renders nothing, since MenuSelect only reads its props', async () => {
    const { toJSON } = await render(
      <MenuSelectItem value="en" testPropId="language-en">
        {label.english}
      </MenuSelectItem>,
    );

    expect(toJSON()).toBeNull();
  });
});
