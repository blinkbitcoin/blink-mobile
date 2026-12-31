import type { ErrorLike } from '@apollo/client';
import { createContext, useContext } from 'react';

type NetworkErrorState = {
  networkError: ErrorLike | undefined;
  /** The session token of the request that failed, not necessarily the active account's. */
  token: string | undefined;
  clearNetworkError: () => void;
};

const NetworkErrorContext = createContext<NetworkErrorState>({
  networkError: undefined,
  token: undefined,
  clearNetworkError: () => {},
});

export const NetworkErrorContextProvider = NetworkErrorContext.Provider;

export const useNetworkError = () => useContext(NetworkErrorContext);
