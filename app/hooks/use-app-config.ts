import { type BlinkInstance, resolveBlinkInstanceOrDefault } from '@app/config';
import { usePersistentStateContext } from '@app/store/persistent-state';
import { useCallback, useMemo } from 'react';

export const useAppConfig = () => {
  const { persistentState, updateState } = usePersistentStateContext();

  const appConfig = useMemo(
    () => ({
      token: persistentState.blinkAuthToken,
      blinkInstance: resolveBlinkInstanceOrDefault(persistentState.blinkInstance),
    }),
    [persistentState.blinkAuthToken, persistentState.blinkInstance],
  );

  const setBlinkInstance = useCallback(
    (newInstance: BlinkInstance) => {
      updateState((state) => {
        if (state)
          return {
            ...state,
            blinkInstance: newInstance,
          };
        return undefined;
      });
    },
    [updateState],
  );

  const saveToken = useCallback(
    async (token: string) => {
      updateState((state) => {
        if (state)
          return {
            ...state,
            blinkAuthToken: token,
          };
        return undefined;
      });
    },
    [updateState],
  );

  const saveTokenAndInstance = useCallback(
    async ({ token, instance }: { token: string; instance: BlinkInstance }) => {
      updateState((state) => {
        if (state)
          return {
            ...state,
            blinkInstance: instance,
            blinkAuthToken: token,
          };
        return undefined;
      });
    },
    [updateState],
  );

  return {
    appConfig,
    setBlinkInstance,
    saveToken,
    saveTokenAndInstance,
  };
};
