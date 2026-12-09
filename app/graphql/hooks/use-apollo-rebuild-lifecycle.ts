import type { ApolloClient } from '@apollo/client';
import { reportError } from '@app/utils/error-logging';
import { getCrashlytics, log } from '@react-native-firebase/crashlytics';
import { useCallback, useEffect, useRef } from 'react';

type RegisterActiveClient = (client: ApolloClient) => void;

/** Logs the token-swap as a breadcrumb and aborts the outgoing client; `stop()` failures are reported but never block the new client's build. */
const handleRebuild = (previousClient: ApolloClient | null, nextTokenPresent: boolean): void => {
  if (!previousClient) return;
  log(getCrashlytics(), `Apollo client rebuild: token present=${nextTokenPresent}`);
  try {
    previousClient.stop();
  } catch (err) {
    reportError('Apollo client stop', err);
  }
};

export const useApolloRebuildLifecycle = (
  effectiveToken: string,
): { registerActiveClient: RegisterActiveClient } => {
  const previousClientRef = useRef<ApolloClient | null>(null);

  useEffect(() => {
    handleRebuild(previousClientRef.current, Boolean(effectiveToken));
  }, [effectiveToken]);

  const registerActiveClient = useCallback<RegisterActiveClient>((client) => {
    previousClientRef.current = client;
  }, []);

  return { registerActiveClient };
};
