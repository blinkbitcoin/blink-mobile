import { getDevScenario } from '@app/config/dev-scenario';
import { recordAppError, toError } from '@app/utils/error-reporting';
import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchPlaceDetails } from './api';
import type { BtcMapPlaceDetails } from './types';

type State = {
  // The place (and attempt) this state describes, so a consumer can tell whether
  // what it is holding belongs to the place it is currently drawing.
  id?: number;
  attempt: number;
  details: BtcMapPlaceDetails | null;
  isLoading: boolean;
  hasError: boolean;
};

/** What a request for `id` starts from: idle without an id, loading with one. */
const initialStateFor = (id: number | undefined, attempt: number): State => ({
  id,
  attempt,
  details: null,
  isLoading: Boolean(id),
  hasError: false,
});

/**
 * Everything about one place beyond its pin.
 *
 * The offline snapshot deliberately holds only coordinates and an icon, so the
 * name, hours and contact details are fetched when a place is actually opened.
 * BTC Map has no batch endpoint, which makes on-demand the only option anyway.
 */
export const useBtcMapPlaceDetails = (id?: number) => {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>(() => initialStateFor(id, attempt));

  // A new id or a retry starts over from idle or loading before anything is shown.
  if (state.id !== id || state.attempt !== attempt) {
    setState(initialStateFor(id, attempt));
  }

  // Identifies the request, not the place: tapping A then B then A again leaves
  // two live requests for A, and only the newest of them may write state.
  const requestRef = useRef(0);

  useEffect(() => {
    requestRef.current += 1;
    const request = requestRef.current;

    if (!id) return;

    const load = async () => {
      const devScenario = __DEV__ ? getDevScenario() : null;
      if (devScenario === 'map:place-requires-app' && id === 999011) {
        setState({
          id,
          attempt,
          details: {
            id,
            name: 'Café Lolita',
            address: 'El Zonte',
            requiredAppUrl: 'https://example.app/pay',
          },
          isLoading: false,
          hasError: false,
        });
        return;
      }
      if (devScenario === 'map:unnamed-place' && id === 999012) {
        setState({
          id,
          attempt,
          details: {
            id,
            name: '',
            address: 'El Zonte',
          },
          isLoading: false,
          hasError: false,
        });
        return;
      }
      if (devScenario === 'map:details-error' && id === 999011) {
        if (attempt === 0) {
          setState({ id, attempt, details: null, isLoading: false, hasError: true });
        } else {
          setState({
            id,
            attempt,
            details: { id, name: 'Café Lolita', address: 'El Zonte' },
            isLoading: false,
            hasError: false,
          });
        }
        return;
      }
      if (devScenario === 'map:closing-soon' && id === 999011) {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const open = new Date(now.getTime() - 60 * 60 * 1000);
        const close = new Date(now.getTime() + 60 * 1000);
        const hours = `Mo-Su ${pad(open.getHours())}:${pad(open.getMinutes())}-${pad(close.getHours())}:${pad(close.getMinutes())}`;
        setState({
          id,
          attempt,
          details: {
            id,
            name: 'Café Lolita',
            address: 'El Zonte',
            openingHours: hours,
          },
          isLoading: false,
          hasError: false,
        });
        return;
      }
      try {
        const details = await fetchPlaceDetails(id);
        if (requestRef.current !== request) return;
        setState({ id, attempt, details, isLoading: false, hasError: false });
      } catch (error) {
        recordAppError(toError(error), { dedupKey: 'btcmap-place-details' });
        if (requestRef.current !== request) return;
        setState({ id, attempt, details: null, isLoading: false, hasError: true });
      }
    };

    load();
  }, [id, attempt]);

  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);

  // A render can run before the effect that reacts to a new id, so anything the
  // previous place loaded is withheld until the state catches up.
  const isCurrent = state.id === id && state.attempt === attempt;
  return {
    details: isCurrent ? state.details : null,
    isLoading: isCurrent ? state.isLoading : Boolean(id),
    hasError: isCurrent ? state.hasError : false,
    retry,
  };
};
