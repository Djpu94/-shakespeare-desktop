import type { BinderNode, ShakespeareApi } from "@shakespeare/shared";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { InspectorMetadataSession } from "./inspector-session.js";

interface UseInspectorMetadataOptions {
  api: Pick<ShakespeareApi, "updateBinderNode" | "flushBinderMetadata">;
  /** The document shown in the editor, or null when none is open. */
  node: BinderNode | null;
  onNodeUpdated(node: BinderNode): void;
}

export function useInspectorMetadata({
  api,
  node,
  onNodeUpdated,
}: UseInspectorMetadataOptions) {
  const onNodeUpdatedRef = useRef(onNodeUpdated);
  const [session] = useState(
    () =>
      new InspectorMetadataSession({
        api,
        onNodeUpdated: (updated) => onNodeUpdatedRef.current(updated),
      }),
  );

  useEffect(() => {
    onNodeUpdatedRef.current = onNodeUpdated;
  }, [onNodeUpdated]);

  useEffect(() => {
    void session.open(node);
  }, [session, node]);

  // Unmount may happen in StrictMode during development; flushing is safe to repeat.
  useEffect(
    () => () => {
      void session.flush();
    },
    [session],
  );

  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  return { session, snapshot };
}

/** Tracks the narrow-layout media query; the inspector becomes an overlay. */
export function useMatchMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
