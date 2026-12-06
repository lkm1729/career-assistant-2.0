import { Agent } from 'undici';
// A finite application AbortSignal owns the total deadline and cancellation.
// Independent connect/header/body defaults must not stop a long thinking request.
export function generationDispatcher(signal: AbortSignal) {
  return new Agent({ connect: { timeout: 0, signal }, headersTimeout: 0, bodyTimeout: 0 });
}
