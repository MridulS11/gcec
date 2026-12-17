export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

export function parsePaginationParams(
  searchParams: URLSearchParams,
  opts: { defaultPageSize?: number; maxPageSize?: number } = {},
) {
  const defaultPageSize = opts.defaultPageSize ?? 10;
  const maxPageSize = opts.maxPageSize ?? 100;

  const rawQ = (searchParams.get("q") ?? "").trim();
  const rawPage = searchParams.get("page");
  const rawPageSize = searchParams.get("pageSize");

  const isPaginated =
    searchParams.has("page") ||
    searchParams.has("pageSize") ||
    searchParams.has("q");

  const parsedPage = Number.parseInt(rawPage ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const parsedPageSize = Number.parseInt(
    rawPageSize ?? String(defaultPageSize),
    10,
  );
  const pageSize =
    Number.isFinite(parsedPageSize) && parsedPageSize > 0
      ? Math.min(parsedPageSize, maxPageSize)
      : defaultPageSize;

  const offset = (page - 1) * pageSize;
  const pattern = rawQ ? `%${escapeLikePattern(rawQ)}%` : null;

  return {
    q: rawQ,
    page,
    pageSize,
    offset,
    pattern,
    isPaginated,
  };
}

export function buildPaginationMeta(
  page: number,
  pageSize: number,
  total: number,
): PaginationMeta {
  const safeTotal = Math.max(0, total);
  const totalPages = Math.max(1, Math.ceil(safeTotal / pageSize));
  const clampedPage = Math.min(Math.max(1, page), totalPages);
  return {
    page: clampedPage,
    pageSize,
    total: safeTotal,
    totalPages,
    hasNext: clampedPage < totalPages,
    hasPrev: clampedPage > 1,
  };
}
