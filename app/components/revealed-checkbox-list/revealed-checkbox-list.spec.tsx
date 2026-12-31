import { RevealedCheckboxList } from '@app/components/revealed-checkbox-list';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';

const labels = ['First', 'Second', 'Third'];

const renderList = async (onAllCheckedChange: (allChecked: boolean) => void = jest.fn()) =>
  render(
    <ThemeProvider>
      <RevealedCheckboxList
        labels={labels}
        testIdPrefix="check"
        onAllCheckedChange={onAllCheckedChange}
      />
    </ThemeProvider>,
  );

describe('RevealedCheckboxList', () => {
  it('reveals only the first checkbox until each preceding one is checked', async () => {
    await renderList();

    expect(screen.getAllByRole('checkbox')).toHaveLength(1);

    await fireEvent.press(screen.getByText('First'));
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);

    await fireEvent.press(screen.getByText('Second'));
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('keeps revealed checkboxes visible after an earlier one is unchecked (monotonic)', async () => {
    await renderList();

    await fireEvent.press(screen.getByText('First'));
    await fireEvent.press(screen.getByText('Second'));
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);

    await fireEvent.press(screen.getByText('First'));
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('reports allChecked=true only once every box is checked', async () => {
    const onAllCheckedChange = jest.fn();
    await renderList(onAllCheckedChange);

    await fireEvent.press(screen.getByText('First'));
    await fireEvent.press(screen.getByText('Second'));
    expect(onAllCheckedChange).not.toHaveBeenCalledWith(true);

    await fireEvent.press(screen.getByText('Third'));
    expect(onAllCheckedChange).toHaveBeenLastCalledWith(true);
  });

  it('reports allChecked=false again once a box is unchecked (no one-way latch)', async () => {
    const onAllCheckedChange = jest.fn();
    await renderList(onAllCheckedChange);

    await fireEvent.press(screen.getByText('First'));
    await fireEvent.press(screen.getByText('Second'));
    await fireEvent.press(screen.getByText('Third'));
    expect(onAllCheckedChange).toHaveBeenLastCalledWith(true);

    await fireEvent.press(screen.getByText('First'));
    expect(onAllCheckedChange).toHaveBeenLastCalledWith(false);
  });

  it('gives duplicate labels stable, independent keys (no key collision)', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const onAllCheckedChange = jest.fn();
    await render(
      <ThemeProvider>
        <RevealedCheckboxList
          labels={['Same', 'Same']}
          testIdPrefix="dup"
          onAllCheckedChange={onAllCheckedChange}
        />
      </ThemeProvider>,
    );

    await fireEvent.press(screen.getByTestId('dup-0'));
    expect(onAllCheckedChange).not.toHaveBeenCalledWith(true);
    await fireEvent.press(screen.getByTestId('dup-1'));
    expect(onAllCheckedChange).toHaveBeenLastCalledWith(true);

    const keyCollisionWarnings = errorSpy.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === 'string' && arg.includes('same key')),
    );
    expect(keyCollisionWarnings).toHaveLength(0);
    errorSpy.mockRestore();
  });
});
