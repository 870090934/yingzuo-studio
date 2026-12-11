import {directorMemoryKinds,type DirectorMemory} from '../shared/director-config';
import type {DirectorProjectScope} from '../shared/director-workspace';
import {appendAgentMemories,readDirectorConfigView} from './director-config';
import {readDirectorChatRecord} from './director-workspace';
import type {NativeClient} from './native';
import type {Store} from './store';

export interface DistilledMemoryItem {
  kind: DirectorMemory['kind'];
  title: string;
  body: string;
}

export interface DistillMemoryResult {
  added: number;
  total: number;
  agentModel: string;
  skipped?: string;
}

const VALID_KINDS = new Set<string>(directorMemoryKinds);

export function parseDistilledMemories(raw: string): DistilledMemoryItem[] {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  const arrStart = body.indexOf('[');
  const arrEnd = body.lastIndexOf(']');
  if (arrStart < 0 || arrEnd <= arrStart) return [];
  try {
    const parsed = JSON.parse(body.slice(arrStart, arrEnd + 1)) as unknown;
    if (!Array.isArray(parsed)) return [];
    const results: DistilledMemoryItem[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as {kind?: unknown; title?: unknown; body?: unknown};
      const kind = typeof row.kind === 'string' && VALID_KINDS.has(row.kind)
        ? (row.kind as DirectorMemory['kind'])
        : 'habit';
      const title = typeof row.title === 'string' ? row.title.replace(/[\r\n]+/g, ' ').trim().slice(0, 60) : '';
      const text = typeof row.body === 'string' ? row.body.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
      if (!title || !text) continue;
      results.push({kind, title, body: text});
      if (results.length >= 3) break;
    }
    return results;
  } catch {
    return [];
  }
}

export async function distillConversationMemory(
  db: Store,
  native: Pick<NativeClient, 'request'>,
  target: {projectId: DirectorProjectScope; conversationId: string},
  options: {force?: boolean} = {},
): Promise<DistillMemoryResult> {
  const view = await readDirectorConfigView(db);
  const agentModel = view.config.settings.model ?? 'default';
  if (!options.force && view.config.settings.autoMemory === false) {
    return {added: 0, total: view.config.memories.length, agentModel, skipped: '自动记忆已关闭'};
  }

  const record = await readDirectorChatRecord(db, target);
  const completed = record.messages.filter(
    m => m.text?.trim() && (m.role === 'user' || !m.outcome || m.outcome === 'completed'),
  );
  // Keep ONLY exchanges whose assistant response was produced by the target agentModel
  // so switching brains in the same conversation never leaks another Agent's turns into this Agent's memory.
  const eligible: typeof completed = [];
  for (let i = 0; i < completed.length; i++) {
    const msg = completed[i]!;
    if (msg.role === 'assistant') {
      const msgModel = msg.model ?? 'default';
      if (msgModel !== agentModel) continue;
      const prev = i > 0 ? completed[i - 1] : undefined;
      if (prev && prev.role === 'user' && eligible[eligible.length - 1] !== prev) {
        eligible.push(prev);
      }
      eligible.push(msg);
    }
  }
  if (eligible.length < 2) {
    return {added: 0, total: view.config.memories.length, agentModel, skipped: '当前 Agent 在本会话中暂无足够对话可沉淀'};
  }

  const recent = eligible.slice(-10);
  let transcript = '';
  for (const msg of recent) {
    const line = `${msg.role === 'user' ? '用户' : 'Agent'}：${msg.text.trim().slice(0, 360)}\n`;
    if (transcript.length + line.length > 2600) break;
    transcript += line;
  }
  if (!transcript.trim()) {
    return {added: 0, total: view.config.memories.length, agentModel, skipped: '无有效对话内容'};
  }

  const existingTitles = view.config.memories
    .filter(m => m.agentModel === agentModel)
    .slice(0, 20)
    .map(m => m.title)
    .join('、');

  const prompt = [
    '请从以下对话中提炼「值得跨对话长期记住」的关键信息（例如：用户希望怎么被称呼、明确约定的人设互动方式、长期审美偏好、创作习惯、人物要求、反复强调的禁忌或满意方案）。',
    '要求：',
    '1. 只输出 JSON 数组，最多 3 条；如果这段对话只是普通测试/寒暄、没有值得长期记住的新信息，直接输出 []。',
    '2. 每条格式：{"kind":"habit|aesthetic|character|effect|work|feedback|recipe","title":"6-18字简短标题","body":"一句话概括核心记忆"}。',
    '3. 不要重复以下已存在的记忆标题：' + (existingTitles || '（暂无）'),
    '4. 不要输出任何解释文字，只输出 JSON 数组。',
    '',
    '【近期对话】',
    transcript.trim(),
  ].join('\n');

  // Prefer fast local Antigravity CLI (gemini-4-neon-low); fall back to current model if needed.
  let rawText = '';
  try {
    const res = await native.request<{text?: string}>(
      'director.ask',
      {model: 'gemini-4-neon-low', text: prompt},
      45_000,
    );
    rawText = res?.text ?? '';
  } catch (primaryErr) {
    const fallbackModel = view.config.settings.model;
    if (fallbackModel && fallbackModel !== 'gemini-4-neon-low') {
      const res = await native.request<{text?: string}>(
        'director.ask',
        {model: fallbackModel, text: prompt},
        45_000,
      );
      rawText = res?.text ?? '';
    } else if (options.force) {
      throw primaryErr;
    }
  }

  const items = parseDistilledMemories(rawText);
  if (!items.length) {
    return {added: 0, total: view.config.memories.length, agentModel};
  }
  const saved = await appendAgentMemories(db, agentModel, items);
  return {...saved, agentModel};
}
