type Request = { model: string; system: string; output_config?: { effort?: string }; thinking?: { type: string }; messages: { role: string; content: string }[] };
export const CHECK_KEY: string;
export function askClaudeCode(body: Request, claude?: string, onCost?: ((usd: number) => void) | null): Promise<string>;
export function filled(request: unknown, answer: string, lines: string[], claim?: string, row?: string): Request;
type Options = {
  key?: string;
  call?: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;
  ask?: (body: Request) => Promise<string>;
  onError?: (why: string) => void;
};
export function findAnswer(request: unknown, answer: string, lines: string[], options?: Options): Promise<(string[] | null)[]>;
export function askFit(request: unknown, claim: string, answer: string, lines: string[], row: string, options?: Options): Promise<(boolean | null)[]>;
