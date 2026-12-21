export const POINT_SLOT: string;
export const CHECK_KEY: string;
export function checkPoint(
  request: unknown,
  point: string,
  key?: string,
  call?: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>,
): Promise<boolean | null>;
