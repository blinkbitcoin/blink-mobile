import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  ALL_DIRECTIONS,
  type DirectionFilter,
  NoResultsCard,
  TransactionHistoryFilters,
  toggleDirection,
} from '@app/screens/transaction-history/transaction-history-filters';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

describe('toggleDirection', () => {
  it('switches one direction off and leaves the other on', async () => {
    expect(toggleDirection(ALL_DIRECTIONS, 'sent')).toEqual({
      sent: false,
      received: true,
    });
  });

  it('switches a direction back on', async () => {
    expect(toggleDirection({ sent: false, received: true }, 'sent')).toEqual(ALL_DIRECTIONS);
  });

  it('switches to the other direction when the only one on is tapped', async () => {
    expect(toggleDirection({ sent: false, received: true }, 'received')).toEqual({
      sent: true,
      received: false,
    });
    expect(toggleDirection({ sent: true, received: false }, 'sent')).toEqual({
      sent: false,
      received: true,
    });
  });

  it('does not change the filter it was given', async () => {
    const current = { ...ALL_DIRECTIONS };
    toggleDirection(current, 'sent');
    expect(current).toEqual(ALL_DIRECTIONS);
  });
});

describe('TransactionHistoryFilters', () => {
  beforeEach(() => loadLocale('en'));

  const renderPanel = async (directions: DirectionFilter = ALL_DIRECTIONS, searchText = '') => {
    const onToggleDirection = jest.fn();
    const onSearchTextChange = jest.fn();
    await render(
      <ContextForScreen>
        <TransactionHistoryFilters
          directions={directions}
          onToggleDirection={onToggleDirection}
          searchText={searchText}
          onSearchTextChange={onSearchTextChange}
        />
      </ContextForScreen>,
    );
    return { onToggleDirection, onSearchTextChange };
  };

  it('shows Sent and Received as selected by default', async () => {
    await renderPanel();

    expect(screen.getByTestId('filter-sent').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId('filter-received').props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('marks a direction that is off as not selected', async () => {
    await renderPanel({ sent: false, received: true });

    expect(screen.getByTestId('filter-sent').props.accessibilityState).toMatchObject({
      selected: false,
    });
  });

  it('reports which tab was tapped', async () => {
    const { onToggleDirection } = await renderPanel();

    await fireEvent.press(screen.getByTestId('filter-received'));
    await fireEvent.press(screen.getByTestId('filter-sent'));

    expect(onToggleDirection.mock.calls).toEqual([['received'], ['sent']]);
  });

  it('passes typed search text through', async () => {
    const { onSearchTextChange } = await renderPanel();

    await fireEvent.changeText(screen.getByTestId('transaction-history-search'), 'coffee');

    expect(onSearchTextChange).toHaveBeenCalledWith('coffee');
  });

  it('shows the search text it is given', async () => {
    await renderPanel(ALL_DIRECTIONS, 'coffee');

    expect(screen.getByTestId('transaction-history-search').props.value).toBe('coffee');
  });

  it('shows no clear button while the search is empty', async () => {
    await renderPanel();

    expect(screen.queryByTestId('transaction-history-search-clear')).toBeNull();
  });

  it('empties the search with the clear button', async () => {
    const { onSearchTextChange } = await renderPanel(ALL_DIRECTIONS, 'coffee');

    const clear = screen.getByTestId('transaction-history-search-clear');
    expect(clear.props.accessibilityLabel).toBe('Clear search');
    await fireEvent.press(clear);

    expect(onSearchTextChange).toHaveBeenCalledWith('');
  });

  it('reads each control by its translated name, not its test id', async () => {
    await renderPanel();

    expect(screen.getByTestId('filter-sent').props.accessibilityLabel).toBe('Sent');
    expect(screen.getByTestId('filter-received').props.accessibilityLabel).toBe('Received');
    expect(screen.getByTestId('transaction-history-search').props.accessibilityLabel).toBe(
      'Search',
    );
  });

  it("leaves the panel's controls reachable on their own", async () => {
    await renderPanel();

    expect(screen.getByTestId('transaction-history-filters').props.accessible).not.toBe(true);
  });

  it('shows the search placeholder', async () => {
    await renderPanel();

    expect(screen.getByPlaceholderText('Search...')).toBeTruthy();
  });
});

describe('NoResultsCard', () => {
  beforeEach(() => loadLocale('en'));

  it('says nothing came back once the search is done', async () => {
    await render(
      <ContextForScreen>
        <NoResultsCard expanding={false} />
      </ContextForScreen>,
    );

    expect(screen.getByText('Nothing came back')).toBeTruthy();
    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(0);
  });

  it('lets a screen reader read its message instead of a test id', async () => {
    await render(
      <ContextForScreen>
        <NoResultsCard expanding={false} />
      </ContextForScreen>,
    );

    expect(
      screen.getByTestId('transaction-history-no-results').props.accessibilityLabel,
    ).toBeUndefined();
  });

  it('shows a spinner while older payments load to search through', async () => {
    await render(
      <ContextForScreen>
        <NoResultsCard expanding />
      </ContextForScreen>,
    );

    expect(screen.getByText('Expanding search')).toBeTruthy();
    expect(screen.container.queryAll((node) => node.type === 'ActivityIndicator')).toHaveLength(1);
  });
});
