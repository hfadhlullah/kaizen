import { useLayoutEffect, useState } from "react";

/** Change the line on entering an empty view or switching to another empty project. */
export function useEmptyJoke(jokes: readonly string[], empty: boolean, project: string) {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * jokes.length));
  useLayoutEffect(() => {
    if (!empty || jokes.length < 2) return;
    const step = 1 + Math.floor(Math.random() * (jokes.length - 1));
    setIndex((previous) => (previous + step) % jokes.length);
  }, [empty, project, jokes]);
  return jokes[index];
}
