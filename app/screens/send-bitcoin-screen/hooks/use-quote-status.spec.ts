import { useQuoteStatus } from '@app/screens/send-bitcoin-screen/hooks/use-quote-status';
import { act, renderHook } from '@testing-library/react-native';

const renderWithKey = async (initialKey: string | null) =>
  renderHook(({ inputsKey }: { inputsKey: string | null }) => useQuoteStatus(inputsKey), {
    initialProps: { inputsKey: initialKey },
  });

describe('useQuoteStatus', () => {
  it('reports nothing to quote when the inputs are incomplete', async () => {
    const { result } = await renderWithKey(null);

    expect(result.current.hasQuote).toBe(false);
    expect(result.current.hasFailed).toBe(false);
    expect(result.current.isQuoting).toBe(false);
  });

  it('is quoting from the render the inputs complete, before any request runs', async () => {
    const { result, rerender } = await renderWithKey(null);

    await rerender({ inputsKey: 'wallet|address|1000' });

    expect(result.current.isQuoting).toBe(true);
    expect(result.current.hasQuote).toBe(false);
  });

  it('holds a quote once one is marked for the current inputs', async () => {
    const { result } = await renderWithKey('wallet|address|1000');

    await act(() => result.current.markQuoted());

    expect(result.current.hasQuote).toBe(true);
    expect(result.current.isQuoting).toBe(false);
  });

  it('holds a failure once one is marked for the current inputs', async () => {
    const { result } = await renderWithKey('wallet|address|1000');

    await act(() => result.current.markFailed());

    expect(result.current.hasFailed).toBe(true);
    expect(result.current.hasQuote).toBe(false);
    expect(result.current.isQuoting).toBe(false);
  });

  it('drops the quote on the very render the inputs change', async () => {
    const { result, rerender } = await renderWithKey('wallet|address|1000');

    await act(() => result.current.markQuoted());
    await rerender({ inputsKey: 'wallet|address|9999' });

    // Read before any request for the new inputs runs: the fee on hand is the old one's.
    expect(result.current.hasQuote).toBe(false);
    expect(result.current.isQuoting).toBe(true);
  });

  it('drops a failure on the very render the inputs change', async () => {
    const { result, rerender } = await renderWithKey('wallet|address|1000');

    await act(() => result.current.markFailed());
    await rerender({ inputsKey: 'wallet|address|9999' });

    expect(result.current.hasFailed).toBe(false);
    expect(result.current.isQuoting).toBe(true);
  });

  it('ignores an outcome marked for inputs that have since changed', async () => {
    const { result, rerender } = await renderWithKey('wallet|address|1000');

    // Captured while the old inputs were current, as an in-flight request's closure would.
    const markStaleQuote = result.current.markQuoted;
    await rerender({ inputsKey: 'wallet|address|9999' });
    await act(() => markStaleQuote());

    expect(result.current.hasQuote).toBe(false);
    expect(result.current.isQuoting).toBe(true);
  });

  it('clears a failure when a retry over unchanged inputs goes out', async () => {
    const { result } = await renderWithKey('recommended-fees');

    await act(() => result.current.markFailed());
    await act(() => result.current.discardQuote());

    expect(result.current.hasFailed).toBe(false);
    expect(result.current.isQuoting).toBe(true);
  });

  it('retires a failure when a later quote lands for the same inputs', async () => {
    const { result } = await renderWithKey('recommended-fees');

    await act(() => result.current.markFailed());
    await act(() => result.current.markQuoted());

    expect(result.current.hasQuote).toBe(true);
    expect(result.current.hasFailed).toBe(false);
  });

  it('retires a quote when a later attempt fails for the same inputs', async () => {
    const { result } = await renderWithKey('recommended-fees');

    await act(() => result.current.markQuoted());
    await act(() => result.current.markFailed());

    expect(result.current.hasFailed).toBe(true);
    expect(result.current.hasQuote).toBe(false);
  });

  it('does not resurrect a quote when the inputs return to an earlier value', async () => {
    const { result, rerender } = await renderWithKey('wallet|address|1000');

    await act(() => result.current.markQuoted());

    // The amount is cleared, and the caller's gate discards on the way through.
    await rerender({ inputsKey: null });
    await act(() => result.current.discardQuote());

    // The same amount is typed again, producing the very key the old quote answered to.
    await rerender({ inputsKey: 'wallet|address|1000' });

    expect(result.current.hasQuote).toBe(false);
    expect(result.current.isQuoting).toBe(true);
  });

  it('keeps an outcome marked while the inputs are absent out of the way', async () => {
    const { result, rerender } = await renderWithKey(null);

    await act(() => result.current.markQuoted());
    await rerender({ inputsKey: 'wallet|address|1000' });

    // Marking against a null key must not pass for a quote once real inputs arrive.
    expect(result.current.hasQuote).toBe(false);
    expect(result.current.isQuoting).toBe(true);
  });
});
