/** The names of the fields that say something different. */
export const changedFields = <T extends object>(a: T, b: T): string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (key) => JSON.stringify(sorted(a, key)) !== JSON.stringify(sorted(b, key)),
  );

/** A field's value with its keys in order, as the browser may send them back in another. */
function sorted(item: object, key: string): unknown {
  const sort = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sort)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([x], [y]) => x.localeCompare(y))
              .map(([name, inner]) => [name, sort(inner)]),
          )
        : value;
  return sort((item as Record<string, unknown>)[key]);
}
