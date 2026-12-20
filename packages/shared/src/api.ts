/** 统一响应包装 */
export interface ApiOk<T> {
  code: 0;
  data: T;
  traceId: string;
}

export interface ApiErr {
  code: number;
  message: string;
  traceId: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const ok = <T>(data: T, traceId = ""): ApiOk<T> => ({ code: 0, data, traceId });
