import { useDismissibleErrorMsg } from '@app/screens/send-bitcoin-screen/hooks/use-dismissible-error-msg';
import { act, renderHook } from '@testing-library/react-native';

type ErrorMsg = { message: string };
type Props = { error: ErrorMsg | undefined };

const renderSheetState = (error: ErrorMsg | undefined) =>
  renderHook(({ error }: Props) => useDismissibleErrorMsg(error), {
    initialProps: { error },
  });

describe('useDismissibleErrorMsg', () => {
  it('is hidden while there is no error', async () => {
    const { result } = await renderSheetState(undefined);

    expect(result.current.isVisible).toBe(false);
    expect(result.current.shown).toBeUndefined();
  });

  it('shows an error as it appears', async () => {
    const error = { message: 'Low funds' };
    const { result } = await renderSheetState(error);

    expect(result.current.isVisible).toBe(true);
    expect(result.current.shown).toBe(error);
  });

  it('stays closed once dismissed while the same error holds', async () => {
    const error = { message: 'Low funds' };
    const { result, rerender } = await renderSheetState(error);

    await act(() => result.current.dismiss());
    await rerender({ error });

    expect(result.current.isVisible).toBe(false);
  });

  it('opens again for a new error, even one with the same text', async () => {
    const { result, rerender } = await renderSheetState({ message: 'Low funds' });

    await act(() => result.current.dismiss());
    await rerender({ error: { message: 'Low funds' } });

    expect(result.current.isVisible).toBe(true);
  });

  it('keeps showing the last error while the sheet slides out after it cleared', async () => {
    const error = { message: 'Low funds' };
    const { result, rerender } = await renderSheetState(error);

    await rerender({ error: undefined });

    expect(result.current.isVisible).toBe(false);
    expect(result.current.shown).toBe(error);
  });

  it('shows a dismissed error again on reopen', async () => {
    const error = { message: 'Low funds' };
    const { result, rerender } = await renderSheetState(error);
    await act(() => result.current.dismiss());
    await rerender({ error });

    await act(() => result.current.reopen());

    expect(result.current.isVisible).toBe(true);
  });

  it('shows nothing on reopen once the error is gone', async () => {
    const { result, rerender } = await renderSheetState({ message: 'Low funds' });
    await act(() => result.current.dismiss());
    await rerender({ error: undefined });

    await act(() => result.current.reopen());

    expect(result.current.isVisible).toBe(false);
  });
});
