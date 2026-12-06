import { AiError, type Protocol } from '../shared/ai.js';
import { streamChat } from './chat-completions.js';
import {nonStreaming} from './non-streaming';
import { streamAnthropic } from './anthropic.js';
import { streamResponses } from './responses.js';
export function streamModel(protocol: Protocol, options: Parameters<typeof streamChat>[0]) {
  if(protocol==='gemini')throw new AiError('Gemini 原生协议已停用，请更换供应商协议。');
  if(options.forceStream===false)return nonStreaming(protocol,options);
  if (protocol === 'chat-completions') return streamChat(options);
  if (protocol === 'responses') return streamResponses(options);
  if (protocol === 'anthropic') return streamAnthropic(options);
  throw new AiError('此接口协议尚未实现。');
}
