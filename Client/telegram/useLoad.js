import { useCallback, useEffect, useState } from "react";

// Last answers of the lists, shown at once while they are asked for again.
const remembered = new Map();
export const forgetLoad = (key) => remembered.delete(key);

/** { data, error, loading, reload } for one request. */
export function useLoad(load, key, { remember = false } = {}) {
  const [state, setState] = useState(() => ({ loading: true, data: remember ? remembered.get(key) : undefined }));
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    setState((previous) => ({ ...previous, loading: true, error: undefined }));
    load().then(
      (data) => {
        if (!current) return;
        if (remember) remembered.set(key, data);
        setState({ data, loading: false });
      },
      (error) => current && setState((previous) => ({ ...previous, error, loading: false })),
    );
    return () => {
      current = false;
    };
    // `load` is made anew on every render; `key` says when to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, round]);

  const reload = useCallback(() => setRound((value) => value + 1), []);
  return { ...state, reload };
}
