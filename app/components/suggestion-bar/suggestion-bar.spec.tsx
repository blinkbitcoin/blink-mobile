import { SuggestionBar } from '@app/components/suggestion-bar';
import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { JsonElement as ReactTestRendererJSON } from 'test-renderer';
import { ContextForScreen } from '../../../__tests__/screens/helper';

describe('SuggestionBar', () => {
  const mockOnSelect = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders nothing when suggestions are empty', async () => {
    const { queryByRole } = await render(
      <ContextForScreen>
        <SuggestionBar suggestions={[]} onSelect={mockOnSelect} />
      </ContextForScreen>,
    );

    expect(queryByRole('button')).toBeNull();
  });

  it('renders all suggestions as chips', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <SuggestionBar suggestions={['hello', 'help', 'helmet']} onSelect={mockOnSelect} />
      </ContextForScreen>,
    );

    expect(getByText('hello')).toBeTruthy();
    expect(getByText('help')).toBeTruthy();
    expect(getByText('helmet')).toBeTruthy();
  });

  it('calls onSelect with the selected word', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <SuggestionBar suggestions={['hello', 'help']} onSelect={mockOnSelect} />
      </ContextForScreen>,
    );

    await fireEvent.press(getByText('help'));
    expect(mockOnSelect).toHaveBeenCalledWith('help');
  });

  /** The bar's parents are keyboard-avoiding, so it must render in flow — an absolute
   *  bottom offset here stacked on the parent's own keyboard avoidance and floated the
   *  chips over the input rows (#4088 review follow-up). */
  it('renders in flow without absolute positioning or a keyboard offset', async () => {
    const tree = (
      await render(
        <ContextForScreen>
          <SuggestionBar suggestions={['hello']} onSelect={mockOnSelect} />
        </ContextForScreen>,
      )
    ).toJSON() as ReactTestRendererJSON;

    const style = StyleSheet.flatten(tree.props.style);
    expect(style.position).toBeUndefined();
    expect(style.bottom).toBeUndefined();
  });
});
