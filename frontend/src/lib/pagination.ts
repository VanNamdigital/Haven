type PaginatedPayload<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
};

export function unwrapListPayload<T>(payload: unknown): T[] {
  const data = payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)
    ? (payload as { data: unknown }).data
    : payload;
  if (Array.isArray(data)) {
    return data as T[];
  }
  if (data && typeof data === 'object' && Array.isArray((data as PaginatedPayload<T>).items)) {
    return (data as PaginatedPayload<T>).items;
  }
  return [];
}
