export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface ApiErrorInfo {
  status: number;
  code?: string;
  message: string;
  retryAfterSeconds?: number;
  attemptsRemaining?: number;
  isSuspended?: boolean;
  isNetworkError?: boolean;
  isCancelled?: boolean;
}
