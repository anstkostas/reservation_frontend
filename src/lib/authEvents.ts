/**
 * Minimal publish/subscribe channel for auth lifecycle events raised outside React.
 *
 * Why it exists: `apiFetch` is the only place that knows the session is dead (token refresh
 * failed), but it must not touch the TanStack cache — cache calls there restart the 401 loop.
 * It announces the event here instead, and `AuthProvider` reacts inside React.
 */

/** Callback invoked when the session can no longer be renewed. */
export type SessionExpiredListener = () => void;

const sessionExpiredListeners = new Set<SessionExpiredListener>();

/**
 * Registers a listener for the "session expired" event.
 *
 * @param {SessionExpiredListener} listener - Called each time a token refresh fails.
 * @returns {() => void} Unsubscribe function — return it from a `useEffect` for cleanup.
 */
export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

/**
 * Notifies every registered listener that the session has expired.
 * Called by `apiFetch` when a 401 could not be recovered by a token refresh.
 *
 * @returns {void}
 */
export function notifySessionExpired(): void {
  sessionExpiredListeners.forEach((listener) => listener());
}
