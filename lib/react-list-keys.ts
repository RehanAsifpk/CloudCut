/**
 * Stable React list keys when item text may repeat (revision lines, assumptions, warnings).
 * Index is included so keys stay unique even if labels match.
 */
export function listItemKey(listId: string, index: number): string {
  return `${listId}:${index}`;
}