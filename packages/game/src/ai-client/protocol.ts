/**
 * Wire protocol between @jschess/game and the AI worker. Every request
 * carries an id that the game layer uses to correlate with a response.
 *
 * This module deliberately has NO runtime code that depends on @jschess/ai
 * so that @jschess/game stays decoupled from the search engine.
 */
export interface AIRequest {
  readonly id: number;
  readonly fen: string;
  readonly millis: number;
  /**
   * 已经走了多少手。开局库只在前若干手启用；worker 只有 FEN，
   * 数不出步数（FEN 的计数器是写死的），所以由 game 层带过来。
   */
  readonly plies: number;
}

export type AIResponse =
  { readonly id: number; readonly mv: number } | { readonly id: number; readonly error: string };

export function isAIResponse(value: unknown): value is AIResponse {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as { id?: unknown; mv?: unknown; error?: unknown };
  if (typeof v.id !== 'number') return false;
  return typeof v.mv === 'number' || typeof v.error === 'string';
}
