export type SortDirection = 'asc' | 'desc';

export interface MultiSortCriterion<C extends string> {
  column: C;
  direction: SortDirection;
}

/**
 * Updates a multi-column sort stack when the user clicks [column]:
 * - If [column] is already the primary criterion, toggles its direction.
 * - Otherwise promotes [column] to primary (restoring its prior direction or
 *   using [defaultDirectionByColumn]) while keeping remaining criteria in order.
 */
export function updateMultiColumnSort<C extends string>(
  current: readonly MultiSortCriterion<C>[],
  column: C,
  defaultDirectionByColumn: Readonly<Record<C, SortDirection>>
): MultiSortCriterion<C>[] {
  if (current.length > 0 && current[0]!.column === column) {
    const toggled: SortDirection = current[0]!.direction === 'asc' ? 'desc' : 'asc';
    return [{column, direction: toggled}, ...current.slice(1)];
  }
  const existing = current.find((c) => c.column === column);
  const direction = existing ? existing.direction : defaultDirectionByColumn[column];
  const rest = current.filter((c) => c.column !== column);
  return [{column, direction}, ...rest];
}
