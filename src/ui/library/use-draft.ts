import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react';

/**
 * Editor drafts (D65). The popup closes as soon as it loses focus, without unmounting anything,
 * so an editor keeps its unsaved form in `localStorage` while it is open. Leaving the editor
 * inside the app (Save, Cancel, another tab) unmounts it and drops the draft; the popup that
 * opens next goes back to a draft left by a closed popup.
 */
const DRAFT_KEY = 'deskercise.draft';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface StoredDraft {
  route: string;
  savedAt: number;
  value: object;
}

function readDraft(now = Date.now()): StoredDraft | undefined {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    const draft: unknown = raw ? JSON.parse(raw) : undefined;
    if (typeof draft !== 'object' || draft === null) {
      return undefined;
    }
    const { route, savedAt, value } = draft as Record<string, unknown>;
    if (typeof route !== 'string' || typeof savedAt !== 'number' || typeof value !== 'object' || value === null) {
      return undefined;
    }
    return now - savedAt < MAX_AGE_MS ? { route, savedAt, value } : undefined;
  } catch {
    return undefined;
  }
}

/** The screen (a route hash) of a recent draft, for the popup to reopen on. */
export function draftRoute(now = Date.now()): string | undefined {
  return readDraft(now)?.route;
}

/** Forget the draft of one screen, e.g. when its item no longer exists. */
export function discardDraft(route: string): void {
  // Any age: an expired draft of this screen goes too.
  if (readDraft(Number.NEGATIVE_INFINITY)?.route === route) {
    localStorage.removeItem(DRAFT_KEY);
  }
}

/**
 * Form state that survives the popup closing. `route` names the editor screen; `initial`
 * builds the form when there is no draft for it. A draft is laid over a fresh form, so a field
 * added since it was saved keeps its default.
 */
export function useDraft<T extends object>(
  route: string,
  initial: () => T,
): { value: T; setValue: Dispatch<SetStateAction<T>>; restored: boolean } {
  const [start] = useState(() => {
    const draft = readDraft();
    return draft?.route === route
      ? { value: { ...initial(), ...draft.value } as T, restored: true }
      : { value: initial(), restored: false };
  });
  const [value, setRawValue] = useState(start.value);
  const edited = useRef(false);

  const setValue = useCallback<Dispatch<SetStateAction<T>>>((action) => {
    edited.current = true;
    setRawValue(action);
  }, []);

  useEffect(() => {
    if (edited.current) {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ route, savedAt: Date.now(), value } satisfies StoredDraft));
    }
  }, [route, value]);

  useEffect(() => () => discardDraft(route), [route]);

  return { value, setValue, restored: start.restored };
}
