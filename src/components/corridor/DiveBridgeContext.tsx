'use client';

import React, { createContext, useContext, useMemo } from 'react';
import type { DiveBridge, DiveBridgeSnapshot } from './types';

export const DEFAULT_SETTLED_SNAPSHOT: DiveBridgeSnapshot = {
  p: 1,
  reveal: 1,
  visualComplete: true,
  settled: true,
  pinOffsetPx: 0,
  mode: 'direct',
  layoutEpoch: 0,
};

export function createDiveBridge(
  initial: DiveBridgeSnapshot = DEFAULT_SETTLED_SNAPSHOT,
): DiveBridge {
  let snapshot: DiveBridgeSnapshot = initial;
  const listeners = new Set<() => void>();
  return {
    get current() {
      return snapshot;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    publish(next: DiveBridgeSnapshot) {
      if (
        next.p === snapshot.p &&
        next.reveal === snapshot.reveal &&
        next.visualComplete === snapshot.visualComplete &&
        next.settled === snapshot.settled &&
        next.pinOffsetPx === snapshot.pinOffsetPx &&
        next.mode === snapshot.mode &&
        next.layoutEpoch === snapshot.layoutEpoch
      ) {
        return;
      }
      snapshot = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

const FALLBACK_BRIDGE: DiveBridge = createDiveBridge(DEFAULT_SETTLED_SNAPSHOT);

const DiveBridgeContext = createContext<DiveBridge>(FALLBACK_BRIDGE);

export function DiveBridgeProvider({
  initialSnapshot,
  children,
}: {
  initialSnapshot?: DiveBridgeSnapshot;
  children: React.ReactNode;
}) {
  const bridge = useMemo(
    () =>
      createDiveBridge(
        initialSnapshot ?? {
          p: 0,
          reveal: 0,
          visualComplete: false,
          settled: false,
          pinOffsetPx: 0,
          mode: 'scroll',
          layoutEpoch: 0,
        },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return <DiveBridgeContext.Provider value={bridge}>{children}</DiveBridgeContext.Provider>;
}

export function useDiveBridge(): DiveBridge {
  return useContext(DiveBridgeContext);
}
