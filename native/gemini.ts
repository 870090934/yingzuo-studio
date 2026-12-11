import {spawn,type ChildProcess} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {PublicError,safeProviderText} from './types.ts';

export interface GeminiStatus {
  connected: boolean;
  version?: string;
  error?: string;
}

export interface GeminiVisionNameResult {
  title: string;
  tags: string[];
}

export interface GeminiConsultOptions {
  model?: string;
  effort?: 'low' | 'medium' | 'high';
  instructions?: string;
  systemPrompt?: string;
  images?: string[];
  signal?: AbortSignal;
  delta?: (text: string) => void;
  promptTransfer?: boolean;
  tool?: (name: string, args: unknown) => Promise<string>;
}

export interface ParsedYingzuoToolCall {
  tool: string;
  args: Record<string, unknown>;
}

export function unpackDirectorMessages(promptText: string): {
  history: Array<{role: 'user' | 'assistant'; content: string}>;
  current: string;
} {
  const trimmed = promptText.trim();
  if (!trimmed.startsWith('{')) return {history: [], current: trimmed};
  // Split optional appended workbench blocks after the initial JSON payload.
  let depth = 0;
  let inStr = false;
  let esc = false;
  let jsonEnd = -1;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        jsonEnd = i + 1;
        break;
      }
    }
  }
  if (jsonEnd <= 0) return {history: [], current: trimmed};
  try {
    const parsed = JSON.parse(trimmed.slice(0, jsonEnd)) as {
      近期对话?: Array<{role?: string; text?: string}>;
      相关工作台资料?: unknown[];
      用户指定引用?: unknown[];
      当前消息?: string;
    };
    if (typeof parsed.当前消息 !== 'string') return {history: [], current: trimmed};
    const history: Array<{role: 'user' | 'assistant'; content: string}> = [];
    if (Array.isArray(parsed.近期对话)) {
      for (const item of parsed.近期对话) {
        if ((item?.role === 'user' || item?.role === 'assistant') && typeof item.text === 'string' && item.text.trim()) {
          history.push({role: item.role, content: item.text.trim()});
        }
      }
    }
    const extraSuffix = trimmed.slice(jsonEnd).trim();
    const parts: string[] = [parsed.当前消息.trim()];
    if (Array.isArray(parsed.用户指定引用) && parsed.用户指定引用.length) {
      parts.push(`【用户指定引用】\n${JSON.stringify(parsed.用户指定引用)}`);
    }
    if (Array.isArray(parsed.相关工作台资料) && parsed.相关工作台资料.length) {
      parts.push(`【相关工作台资料】\n${JSON.stringify(parsed.相关工作台资料)}`);
    }
    if (extraSuffix) parts.push(extraSuffix);
    return {history, current: parts.filter(Boolean).join('\n\n')};
  } catch {
    return {history: [], current: trimmed};
  }
}

export function parseYingzuoToolCalls(text: string): {calls: ParsedYingzuoToolCall[]; cleaned: string} {
  const calls: ParsedYingzuoToolCall[] = [];
  const cleaned = text
    .replace(/```yingzuo-tool\s*([\s\S]*?)```/gi, (_match, rawJson: string) => {
      try {
        const parsed = JSON.parse(rawJson.trim()) as {tool?: unknown; args?: unknown};
        if (typeof parsed?.tool === 'string' && parsed.tool.trim()) {
          const args =
            parsed.args && typeof parsed.args === 'object' && !Array.isArray(parsed.args)
              ? (parsed.args as Record<string, unknown>)
              : {};
          calls.push({tool: parsed.tool.trim(), args});
        }
      } catch {
        // Ignore malformed block.
      }
      return '';
    })
    .trim();
  return {calls, cleaned};
}

const ALLOWED_AGY_MODELS = new Set([
  'gemini-4-neon-medium',
  'gemini-4-neon-low',
  'gemini-4-neon-high',
  'gemini-4-carbon-medium',
  'gemini-4-hydrogen-medium',
  'claude-sonnet-5-5-medium',
  'claude-opus-5-5-medium',
]);

const ALLOWED_GEMINI_CLI_MODELS = new Set([
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
]);

const ALLOWED_EVOLINK_CHAT_MODELS = new Set(['grok-4.7']);

function guessMimeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/png';
}

function resolveNodeEntryFromCmd(cmdPath: string): string | undefined {
  try {
    const content = readFileSync(cmdPath, 'utf8');
    const dir = path.dirname(cmdPath);
    const match = content.match(/"%dp0%\\([^"]+\.(?:c?m?js))"/i) ?? content.match(/node_modules\\@google\\gemini-cli\\[^\s"]+\.js/i);
    if (!match) return undefined;
    const rel = match[1] ?? match[0];
    const resolved = path.resolve(dir, rel.replace(/\\/g, path.sep));
    return existsSync(resolved) ? resolved : undefined;
  } catch {
    return undefined;
  }
}

export function discoverAgyEntry(preferred?: string): {command: string; baseArgs: string[]} | undefined {
  const candidates: string[] = [];
  if (preferred && path.isAbsolute(preferred) && /agy/i.test(path.basename(preferred))) candidates.push(preferred);
  const pathEnv = process.env.PATH ?? '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir.trim()) continue;
    candidates.push(path.join(dir, process.platform === 'win32' ? 'agy.exe' : 'agy'));
  }
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) candidates.push(path.join(localAppData, 'agy', 'bin', 'agy.exe'));
    candidates.push(path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe'));
  } else {
    candidates.push(path.join(os.homedir(), '.local', 'bin', 'agy'));
    candidates.push(path.join(os.homedir(), '.agy', 'bin', 'agy'));
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) return {command: candidate, baseArgs: []};
  }
  return undefined;
}

export function discoverGeminiEntry(preferred?: string): {command: string; baseArgs: string[]} | undefined {
  const candidates: string[] = [];
  if (preferred && path.isAbsolute(preferred) && !/agy/i.test(path.basename(preferred))) candidates.push(preferred);
  const pathEnv = process.env.PATH ?? '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir.trim()) continue;
    if (process.platform === 'win32') {
      candidates.push(path.join(dir, 'node_modules', '@google', 'gemini-cli', 'dist', 'index.js'));
      candidates.push(path.join(dir, 'gemini.cmd'));
      candidates.push(path.join(dir, 'gemini.exe'));
    } else {
      candidates.push(path.join(dir, 'gemini'));
    }
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA;
    if (appData) {
      candidates.push(path.join(appData, 'npm', 'node_modules', '@google', 'gemini-cli', 'dist', 'index.js'));
      candidates.push(path.join(appData, 'npm', 'gemini.cmd'));
    }
    candidates.push('D:\\CodexInstalls\\npm-global\\node_modules\\@google\\gemini-cli\\dist\\index.js');
    candidates.push('D:\\CodexInstalls\\npm-global\\gemini.cmd');
  }

  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    if (/\.(?:c?m?js)$/i.test(candidate)) {
      return {command: process.execPath, baseArgs: [candidate]};
    }
    if (/\.cmd$/i.test(candidate)) {
      const entry = resolveNodeEntryFromCmd(candidate);
      if (entry) return {command: process.execPath, baseArgs: [entry]};
      continue;
    }
    return {command: candidate, baseArgs: []};
  }
  return undefined;
}

export function parseVisionNameJson(raw: string): GeminiVisionNameResult {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  let title = '';
  let tags: string[] = [];
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(body.slice(start, end + 1)) as {title?: unknown; tags?: unknown};
      if (typeof parsed.title === 'string') title = parsed.title;
      if (Array.isArray(parsed.tags)) {
        tags = parsed.tags
          .filter((item): item is string => typeof item === 'string')
          .map(s => s.replace(/[#\s,，。、"'`]+/g, '').trim())
          .filter(s => s.length >= 1 && s.length <= 16)
          .slice(0, 6);
      }
    } catch {
      // Fall through to plain-line parsing.
    }
  }
  if (!title) {
    const firstLine = body.split(/\r?\n/).find(line => line.trim()) ?? '';
    title = firstLine.replace(/^["'「『【#\s]+|["'」』】\s.。!！?？]+$/g, '');
  }
  title = title.replace(/[\r\n\t]+/g, ' ').replace(/^["'「『]+|["'」』]+$/g, '').trim().slice(0, 24);
  if (!title) throw new PublicError('模型未返回有效的图片标题。');
  return {title, tags: [...new Set(tags)]};
}

export class GeminiCliRunner {
  private readonly activeChildren = new Set<ChildProcess>();

  constructor(private readonly preferred?: string) {}

  shutdown(): void {
    for (const child of this.activeChildren) {
      try {
        child.kill();
      } catch {
        // Ignore already-exited child.
      }
    }
    this.activeChildren.clear();
  }

  private execEntry(
    entry: {command: string; baseArgs: string[]},
    label: string,
    args: string[],
    options: {cwd?: string; signal?: AbortSignal; timeoutMs: number; onStdout?: (chunk: string) => void},
  ): Promise<{stdout: string; stderr: string; code: number | null}> {
    return new Promise((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(new PublicError(`${label} 请求已取消。`));
        return;
      }
      const scrubbedEnv: NodeJS.ProcessEnv = {...process.env};
      for (const secretKey of ['EVOLINK_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'CODEX_API_KEY']) {
        delete scrubbedEnv[secretKey];
      }
      if (label === 'Antigravity CLI') {
        delete scrubbedEnv.GEMINI_API_KEY;
      }
      const child = spawn(entry.command, [...entry.baseArgs, ...args], {
        cwd: options.cwd,
        env: scrubbedEnv,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.activeChildren.add(child);
      let stdout = '';
      let stderr = '';
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onAbort);
        this.activeChildren.delete(child);
      };
      const killChild = () => {
        try {
          child.kill();
        } catch {
          // Ignore.
        }
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        killChild();
        reject(new PublicError(`${label} 请求已取消。`));
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        killChild();
        reject(new PublicError(`${label} 响应超时，请检查网络或登录状态。`));
      }, options.timeoutMs);

      options.signal?.addEventListener('abort', onAbort, {once: true});

      child.stdout?.setEncoding('utf8');
      child.stdout?.on('data', (chunk: string) => {
        stdout += chunk;
        options.onStdout?.(chunk);
      });
      child.stderr?.setEncoding('utf8');
      child.stderr?.on('data', (chunk: string) => {
        stderr += chunk;
      });
      child.on('error', err => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new PublicError(`无法启动本机 ${label}：${safeProviderText(err.message)}`));
      });
      child.on('close', code => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({stdout, stderr, code});
      });
    });
  }

  private async consultEvoLinkChat(
    model: string,
    promptText: string,
    options: GeminiConsultOptions,
  ): Promise<{text: string; usage?: {inputTokens: number; outputTokens: number; cachedInputTokens?: number}}> {
    const apiKey = process.env.EVOLINK_API_KEY?.trim();
    if (!apiKey) {
      throw new PublicError('EvoLink Grok 4.7 需要本机环境变量 EVOLINK_API_KEY，请设置后重启 Chrome。');
    }
    const sysParts: string[] = [];
    if (options.systemPrompt?.trim()) sysParts.push(options.systemPrompt.trim());
    if (options.tool) {
      sysParts.push(
        options.promptTransfer
          ? '【工作台工具能力】用户当前明确要求写入工作台创作提示词。请调用 yingzuo 工具（tool="prompt_change"，args={"text":"可直接使用的最终提示词正文"}）完成写入，只凭工具返回回执报告结果，不在这一步发起生成。'
          : '【工作台工具能力】需要读取映作业务资料、写入创作提示词（prompt_change）、查找配方（quick_recipe / read_object）或准备待确认生图任务（prepare_task）时，可按需调用 yingzuo 工具（先调用 tool="discover" 可查看全部可用能力）。普通聊天无需调用工具。',
      );
    }
    if (options.instructions?.trim()) sysParts.push(`【工作规范】\n${options.instructions.trim()}`);

    const {history, current} = unpackDirectorMessages(promptText);
    const userContent: Array<{type: 'text'; text: string} | {type: 'image_url'; image_url: {url: string}}> = [
      {type: 'text', text: current},
    ];
    for (const filePath of options.images ?? []) {
      const bytes = await readFile(filePath);
      const mime = guessMimeFromPath(filePath);
      userContent.push({
        type: 'image_url',
        image_url: {url: `data:${mime};base64,${bytes.toString('base64')}`},
      });
    }

    const messages: Array<Record<string, unknown>> = [];
    if (sysParts.length) messages.push({role: 'system', content: sysParts.join('\n\n')});
    for (const item of history) messages.push({role: item.role, content: item.content});
    messages.push({role: 'user', content: userContent.length === 1 ? current : userContent});

    const tools = options.tool
      ? [
          {
            type: 'function',
            function: {
              name: 'yingzuo',
              description:
                '读取映作工作台业务资料、写入创作提示词或准备待用户确认的操作。tool="discover" 可按 query 查找可用能力及参数；tool="prompt_change" 可写入创作提示词（args: {text}）。普通聊天无需使用。',
              parameters: {
                type: 'object',
                properties: {
                  tool: {type: 'string', description: '业务工具名，如 discover / prompt_change / read_object / quick_recipe / prepare_task'},
                  args: {type: 'object', description: '对应工具的 JSON 参数对象'},
                },
                required: ['tool', 'args'],
              },
            },
          },
        ]
      : undefined;

    let totalInput = 0;
    let totalOutput = 0;
    let totalCached = 0;
    let hasUsage = false;
    let hasCached = false;
    let toolCallsUsed = 0;

    const MAX_ROUNDS = 6;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const isFinalRound = round === MAX_ROUNDS - 1 || toolCallsUsed >= 10;
      const timeoutSignal = AbortSignal.timeout(120_000);
      const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

      const response = await fetch('https://direct.evolink.ai/v1/chat/completions', {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          reasoning_effort: options.effort ?? 'medium',
          ...(tools && !isFinalRound ? {tools, tool_choice: 'auto'} : {}),
          stream: false,
        }),
        signal,
      }).catch(err => {
        if (options.signal?.aborted) throw new PublicError('EvoLink Grok 请求已取消。');
        throw new PublicError(`EvoLink Grok 连接失败：${safeProviderText(err instanceof Error ? err.message : String(err))}`);
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        const hint = [401, 403].includes(response.status)
          ? '请检查本机 EVOLINK_API_KEY 或模型权限。'
          : safeProviderText(detail).slice(0, 180) || '请检查参数或账户余额。';
        throw new PublicError(`EvoLink Grok 返回错误（HTTP ${response.status}）：${hint}`);
      }

      const json = (await response.json()) as {
        choices?: Array<{
          message?: {
            role?: string;
            content?: string | Array<{type?: string; text?: string}> | null;
            tool_calls?: Array<{id: string; type?: string; function?: {name?: string; arguments?: string}}>;
          };
        }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          prompt_tokens_details?: {cached_tokens?: number};
        };
      };

      if (typeof json?.usage?.prompt_tokens === 'number' && typeof json?.usage?.completion_tokens === 'number') {
        hasUsage = true;
        totalInput += json.usage.prompt_tokens;
        totalOutput += json.usage.completion_tokens;
        if (typeof json.usage.prompt_tokens_details?.cached_tokens === 'number') {
          hasCached = true;
          totalCached += json.usage.prompt_tokens_details.cached_tokens;
        }
      }

      const msg = json?.choices?.[0]?.message;
      const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
      if (options.tool && toolCalls.length > 0 && !isFinalRound) {
        messages.push({
          role: 'assistant',
          content: msg?.content ?? null,
          tool_calls: toolCalls,
        });
        for (const tc of toolCalls) {
          let toolOutput = '';
          if (toolCallsUsed >= 10) {
            toolOutput = JSON.stringify({error: '本轮工具调用次数已达上限（10 次），请直接基于已有信息答复'});
          } else {
            toolCallsUsed++;
            try {
              if (tc.function?.name !== 'yingzuo') {
                toolOutput = JSON.stringify({error: '仅支持调用 yingzuo 工具'});
              } else {
                const parsedArgs = JSON.parse(tc.function.arguments || '{}') as {tool?: unknown; args?: unknown};
                if (typeof parsedArgs?.tool !== 'string' || !parsedArgs.tool.trim()) {
                  toolOutput = JSON.stringify({error: '缺少工具名 tool'});
                } else {
                  toolOutput = await options.tool(parsedArgs.tool.trim(), parsedArgs.args ?? {});
                }
              }
            } catch (err) {
              toolOutput = JSON.stringify({error: safeProviderText(err instanceof Error ? err.message : '工具调用失败')});
            }
          }
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: toolOutput,
          });
        }
        continue;
      }

      const rawContent = msg?.content;
      const text =
        typeof rawContent === 'string'
          ? rawContent.trim()
          : Array.isArray(rawContent)
            ? rawContent.map(p => (typeof p?.text === 'string' ? p.text : '')).join('').trim()
            : '';
      if (!text) throw new PublicError('EvoLink Grok 返回了空内容。');
      options.delta?.(text);
      const usage = hasUsage
        ? {inputTokens: totalInput, outputTokens: totalOutput, ...(hasCached ? {cachedInputTokens: totalCached} : {})}
        : undefined;
      return {text, ...(usage ? {usage} : {})};
    }

    throw new PublicError('EvoLink Grok 工具调用轮次超过上限。');
  }

  async status(): Promise<GeminiStatus> {
    const agy = discoverAgyEntry(this.preferred);
    if (agy) {
      try {
        const {stdout, stderr, code} = await this.execEntry(agy, 'Antigravity CLI', ['--version'], {timeoutMs: 8000});
        if (code === 0) {
          const ver = stdout.trim().match(/\d+\.\d+\.\d+[\w.-]*/)?.[0] ?? stdout.trim().slice(0, 40);
          return {connected: true, version: `Antigravity CLI ${ver || 'installed'}`};
        }
        return {connected: false, error: safeProviderText(stderr || stdout) || 'Antigravity CLI 检查失败'};
      } catch (error) {
        return {connected: false, error: error instanceof Error ? error.message : 'Antigravity CLI 检查失败'};
      }
    }
    const entry = discoverGeminiEntry(this.preferred);
    if (!entry) {
      return {connected: false, error: '未检测到本机 Antigravity CLI (agy) 或 Gemini CLI'};
    }
    try {
      const {stdout, stderr, code} = await this.execEntry(entry, 'Gemini CLI', ['--version'], {timeoutMs: 8000});
      if (code !== 0) {
        return {connected: false, error: safeProviderText(stderr || stdout) || 'Gemini CLI 状态检查失败'};
      }
      const ver = stdout.trim().match(/\d+\.\d+\.\d+[\w.-]*/)?.[0] ?? stdout.trim().slice(0, 40);
      return {connected: true, version: `Gemini CLI ${ver || 'installed'}`};
    } catch (error) {
      return {connected: false, error: error instanceof Error ? error.message : 'Gemini CLI 检查失败'};
    }
  }

  async consult(promptText: string, options: GeminiConsultOptions = {}): Promise<{text: string; usage?: {inputTokens: number; outputTokens: number}}> {
    const requested = options.model ?? (discoverAgyEntry(this.preferred) ? 'gemini-4-neon-medium' : 'gemini-3.5-flash');

    if (ALLOWED_EVOLINK_CHAT_MODELS.has(requested)) {
      return this.consultEvoLinkChat(requested, promptText, options);
    }

    if (ALLOWED_AGY_MODELS.has(requested)) {
      const agy = discoverAgyEntry(this.preferred);
      if (!agy) {
        throw new PublicError('未检测到本机 Antigravity CLI (agy.exe)，请确认已安装 Antigravity CLI。');
      }
      const parts: string[] = [];
      if (options.systemPrompt?.trim()) parts.push(`【系统角色】\n${options.systemPrompt.trim()}`);
      if (options.tool) {
        parts.push(
          options.promptTransfer
            ? '【工作台工具协议】用户明确要求将提示词写入工作台创作框。请在回复中输出一个代码块：\n```yingzuo-tool\n{"tool":"prompt_change","args":{"text":"可直接使用的最终提示词正文"}}\n```\n不要修改磁盘文件。'
            : '【工作台工具协议】仅当用户明确要求写入提示词到工作台或执行工作台操作时，可在回复末尾附带代码块：\n```yingzuo-tool\n{"tool":"prompt_change","args":{"text":"最终提示词正文"}}\n```\n普通聊天不要输出此代码块。',
        );
      }
      if (options.instructions?.trim()) parts.push(`【工作规范】\n${options.instructions.trim()}`);
      const addDirs = new Set<string>();
      if (options.images?.length) {
        for (const img of options.images) addDirs.add(path.dirname(img));
        parts.push(
          `【附加参考图片（请使用 read_file 查看以下本地图片路径）】\n${options.images.join('\n')}`,
        );
      }
      parts.push(promptText.trim());
      const fullPrompt = parts.join('\n\n');
      const args = [
        '--model',
        requested,
        '--output-format',
        'text',
        '--disable-slash-commands',
        '--print-timeout',
        '120s',
        ...[...addDirs].flatMap(dir => ['--add-dir', dir]),
        '-p',
        fullPrompt,
      ];
      const {stdout, stderr, code} = await this.execEntry(agy, 'Antigravity CLI', args, {
        cwd: options.images?.[0] ? path.dirname(options.images[0]) : undefined,
        signal: options.signal,
        timeoutMs: 130_000,
        onStdout: options.tool ? undefined : options.delta,
      });
      if (code !== 0) {
        throw new PublicError(`Antigravity CLI 返回错误：${safeProviderText(stderr || stdout) || `退出码 ${code}`}`);
      }
      const rawText = stdout.trim();
      if (!rawText) throw new PublicError('Antigravity CLI 返回了空内容，请确认已完成账号登录。');
      if (options.tool) {
        const {calls, cleaned} = parseYingzuoToolCalls(rawText);
        if (calls.length) {
          const receipts: string[] = [];
          for (const c of calls.slice(0, 3)) {
            const res = await options.tool(c.tool, c.args).catch(e =>
              JSON.stringify({error: safeProviderText(e instanceof Error ? e.message : '工具执行失败')}),
            );
            receipts.push(res);
          }
          const finalText = cleaned || (receipts.length ? '已提交工作台操作。' : rawText);
          options.delta?.(finalText);
          return {text: finalText};
        }
        options.delta?.(rawText);
      }
      return {text: rawText};
    }

    const model = ALLOWED_GEMINI_CLI_MODELS.has(requested) ? requested : 'gemini-3.5-flash';
    const entry = discoverGeminiEntry(this.preferred);
    if (!entry) {
      throw new PublicError('未检测到本机 Gemini CLI，请改用 Antigravity CLI 模型（如 Gemini 4 Neon）或安装 @google/gemini-cli。');
    }
    const parts: string[] = [];
    if (options.systemPrompt?.trim()) parts.push(`【系统角色】\n${options.systemPrompt.trim()}`);
    if (options.instructions?.trim()) parts.push(`【工作规范】\n${options.instructions.trim()}`);
    if (options.images?.length) {
      parts.push(`【附加参考图片】\n${options.images.map(file => `@${file}`).join('\n')}`);
    }
    parts.push(promptText.trim());
    const fullPrompt = parts.join('\n\n');

    const {stdout, stderr, code} = await this.execEntry(
      entry,
      'Gemini CLI',
      ['--skip-trust', '-m', model, '-p', fullPrompt],
      {
        cwd: options.images?.[0] ? path.dirname(options.images[0]) : undefined,
        signal: options.signal,
        timeoutMs: 120_000,
        onStdout: options.delta,
      },
    );
    if (code !== 0) {
      throw new PublicError(`Gemini CLI 返回错误：${safeProviderText(stderr || stdout) || `退出码 ${code}`}`);
    }
    const text = stdout.trim();
    if (!text) throw new PublicError('Gemini CLI 返回了空内容，请确认已完成登录或环境变量配置。');
    return {text};
  }

  async visionName(imagePath: string, model?: string, signal?: AbortSignal): Promise<GeminiVisionNameResult> {
    const requested = model ?? (discoverAgyEntry(this.preferred) ? 'gemini-4-neon-low' : 'gemini-3.5-flash');

    const realisticNamingRules = [
      '请仔细观看这张写实摄影图片，只输出一个 JSON 对象，格式为 {"title":"6到12字中文画面标题","tags":["标签1","标签2","标签3","标签4"]}。',
      '要求：',
      '1. title 精准概括「影调/场景 + 造型 + 主体姿态」（如：暗红吧台黑丝回眸半身、窗边白衬衫柔光特写），不加书名号和句号。',
      '2. tags 提取 3 到 5 个写实摄影检索标签，优先覆盖：布光影调（如暗红霓虹/夜间CCD/闪光灯直打/窗边柔光/低键暗调）、景别机位（如特写/半身/全身/俯拍/低机位）、场景或服饰关键词；禁止输出“美女、照片、图片、人像、摄影”等宽泛词。',
      '3. 不要输出任何额外解释文字，只输出 JSON 对象。',
    ].join('\n');

    if (ALLOWED_EVOLINK_CHAT_MODELS.has(requested)) {
      const {text} = await this.consultEvoLinkChat(requested, realisticNamingRules, {
        effort: 'low',
        images: [imagePath],
        signal,
      });
      return parseVisionNameJson(text);
    }

    if (ALLOWED_AGY_MODELS.has(requested)) {
      const agy = discoverAgyEntry(this.preferred);
      if (!agy) {
        throw new PublicError('未检测到本机 Antigravity CLI (agy.exe)。');
      }
      const prompt = [`请使用 read_file 查看图片 ${imagePath}。`, realisticNamingRules].join('\n');
      const {stdout, stderr, code} = await this.execEntry(
        agy,
        'Antigravity CLI',
        [
          '--model',
          requested,
          '--output-format',
          'text',
          '--disable-slash-commands',
          '--print-timeout',
          '45s',
          '--add-dir',
          path.dirname(imagePath),
          '-p',
          prompt,
        ],
        {
          cwd: path.dirname(imagePath),
          signal,
          timeoutMs: 50_000,
        },
      );
      if (code !== 0) {
        throw new PublicError(`Antigravity 看图命名失败：${safeProviderText(stderr || stdout) || `退出码 ${code}`}`);
      }
      return parseVisionNameJson(stdout);
    }

    const safeModel = ALLOWED_GEMINI_CLI_MODELS.has(requested) ? requested : 'gemini-3.5-flash';
    const entry = discoverGeminiEntry(this.preferred);
    if (!entry) {
      throw new PublicError('未检测到本机 Gemini CLI。');
    }
    const prompt = [`@${imagePath}`, realisticNamingRules].join('\n');

    const {stdout, stderr, code} = await this.execEntry(
      entry,
      'Gemini CLI',
      ['--skip-trust', '-m', safeModel, '-p', prompt],
      {
        cwd: path.dirname(imagePath),
        signal,
        timeoutMs: 30_000,
      },
    );
    if (code !== 0) {
      throw new PublicError(`Gemini 看图命名失败：${safeProviderText(stderr || stdout) || `退出码 ${code}`}`);
    }
    return parseVisionNameJson(stdout);
  }
}
