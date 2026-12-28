export class PostgrestPaginationError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status?: number, code?: string);
}
export function fetchAllPostgrestRows(
  url: string | URL,
  headers: Record<string, string>,
  pageSize?: number,
  fetchImpl?: typeof fetch
): Promise<Record<string, unknown>[]>;
