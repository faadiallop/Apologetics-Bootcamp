type Request = { model: string; system: string; output_config?: { effort?: string }; thinking?: { type: string }; messages: { role: string; content: string }[] };
export const POINT_SLOT: string;
export const CHECK_KEY: string;
export function askClaudeCode(body: Request, claude?: string): Promise<string>;
export function checkPoint(
  request: unknown,
  point: string,
  options?: {
    key?: string;
    call?: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;
    ask?: (body: Request) => Promise<string>;
    onError?: (why: string) => void;
  },
): Promise<boolean | null>;
