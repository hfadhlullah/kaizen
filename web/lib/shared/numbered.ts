// Names for a row of tabs: the ones that share a name are told apart by a number ("shell", "shell 2").
export function numbered(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return k > 1 ? `${n} ${k}` : n;
  });
}
