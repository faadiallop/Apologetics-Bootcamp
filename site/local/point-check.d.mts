type Request = { model: string; system: string; output_config?: { effort?: string }; thinking?: { type: string }; messages: { role: string; content: string }[] };
export const POINT_SLOT: string;
export const CHECK_KEY: string;
export function askClaudeCode(body: Request, claude?: string): Promise<string>;
type Options = {
  key?: string;
  call?: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;
  ask?: (body: Request) => Promise<string>;
  lines?: string[];
  onError?: (why: string) => void;
};
export function checkPointAnswer(request: unknown, point: string, options?: Options): Promise<{ answer: boolean | null; reply: string | null }>;
export function checkPoint(
  request: unknown,
  point: string,
  options?: Options,
): Promise<boolean | null>;
