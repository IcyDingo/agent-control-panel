// Glue's toolbox: an MCP server on stdio that Glue registers in every connected Claude login (`claude mcp add-json
// --scope user glue-tools`), so any Claude Code session there, started by Glue or not, can propose a goal (with phases)
// or parts for a goal, and read the goals of its workspace. A proposal is a draft: nothing becomes a goal until the
// owner creates it on Home. Each call goes to Glue's own server on this computer with the login's key and the folder
// the session runs in; Glue decides from those which workspace it is about, never from what the call says.
//
// Newline-delimited JSON-RPC 2.0, Node standard library only. GLUE_TOOLS_FILE (port and key) comes from the registration.

import fs from 'node:fs';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const PART = { type: 'object', additionalProperties: false, required: ['text'], properties: {
  text: str('The part: one piece of work an agent could pick up, in one line.', { maxLength: 300 }),
  note: str('What the agent doing it should know: its sub-points and details, or nothing.', { maxLength: 1000 }) } };
/** What the toolbox does, as MCP tools. The name is also the route Glue serves it on. */
export const TOOLS = [
  { name: 'propose_goal',
    description: 'Propose a goal in Glue for the owner to create: a plan agreed in this conversation, as one goal with its parts, in phases when the plan has ordered stages (only the current phase is handed out to agents; the next opens when it is done). Glue shows it on Home as a proposal; it becomes a goal only when the owner clicks Create. Use it only when the user asks for a goal or a plan to be put in Glue.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['title'], properties: {
      title: str('The goal: the outcome, in a few words, e.g. "Sign in with Google".', { maxLength: 120 }),
      context: str('What every agent that picks up a part should know: background, decisions made in this conversation, constraints, links.', { maxLength: 4000 }),
      phases: { type: 'array', maxItems: 12, description: 'The plan\'s stages in order, each with its parts. Give phases or parts, not both.',
        items: { type: 'object', additionalProperties: false, required: ['title', 'parts'], properties: {
          title: str('The phase, in a few words, e.g. "Design".', { maxLength: 80 }), parts: { type: 'array', maxItems: 50, items: PART } } } },
      parts: { type: 'array', maxItems: 50, description: 'The parts, when the plan has no stages.', items: PART } } } },
  { name: 'propose_parts',
    description: 'Propose new parts for a goal that exists, for the owner to add on that goal\'s page with a click. Use it only when the user asks for parts to be added.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['goal', 'parts'], properties: {
      goal: str('The goal: its id or its title, as list_goals gives them.'),
      phase: str('The phase they go in, by its title. Without one, the phase being worked on now.'),
      parts: { type: 'array', minItems: 1, maxItems: 50, items: PART } } } },
  { name: 'list_goals', readOnly: true,
    description: 'List the goals in this workspace in Glue: each with its id, how many parts are done, and which phase it is in.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} } },
  { name: 'read_goal', readOnly: true,
    description: 'Read one goal: its context, its phases, and each part with its note and whether it is to do, being worked on or done.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['goal'], properties: { goal: str('Its id or its title.') } } },
];
const BRIEF = 'These tools put plans into Glue, the owner\'s control panel for coding agents, as goals with parts (and phases). Use propose_goal or propose_parts only when the user asks for a goal, a plan or parts to be put in Glue; pass the plan as it was agreed, with the context an agent needs to do each part without this conversation. A proposal waits on Glue\'s Home for the owner to create it: never say that a goal or a part was made. list_goals and read_goal show what is there already, so you can check before proposing something twice.';
const NO_GLUE = 'Glue did not answer, so nothing was proposed. It may not be running: ask the owner to open Glue, then try again.';

/**
 * The server, over any pair of line streams.
 * @param {object} deps
 * @param {Function} deps.call async (verb, args) => what Glue answered ({ ok, text?, error? }), or null when it could not
 *   be reached
 * @param {Function} deps.write (line) => void: one JSON-RPC message out
 * @param {string} deps.cwd the folder the session runs in: sent with every call, whatever the arguments say
 */
export function createServer({ call, write, cwd }) {
  const send = (o) => write(JSON.stringify({ jsonrpc: '2.0', ...o }));
  const text = (t, isError = false) => ({ content: [{ type: 'text', text: String(t) }], ...(isError ? { isError: true } : {}) });
  async function handle(line) {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.method !== 'string') return;
    const reply = (result) => { if (m.id != null) send({ id: m.id, result }); };
    if (m.method === 'initialize') {
      return reply({ protocolVersion: typeof m.params?.protocolVersion === 'string' ? m.params.protocolVersion : '2025-06-18', capabilities: { tools: {} },
        serverInfo: { name: 'glue-tools', version: '1' }, instructions: BRIEF });
    }
    if (m.method === 'ping') return reply({});
    if (m.method === 'tools/list') return reply({ tools: TOOLS.map(({ name, description, inputSchema, readOnly }) => ({ name, description, inputSchema, ...(readOnly ? { annotations: { readOnlyHint: true } } : {}) })) });
    if (m.method === 'tools/call') {
      const tool = TOOLS.find((t) => t.name === m.params?.name);
      if (!tool) return reply(text(`There is no tool named ${String(m.params?.name ?? '').slice(0, 60)}.`, true));
      const args = m.params?.arguments && typeof m.params.arguments === 'object' ? m.params.arguments : {};
      const r = await call(tool.name, { ...args, cwd }).catch(() => null);
      if (!r) return reply(text(NO_GLUE, true));
      return reply(text(r.ok ? r.text ?? 'Done.' : r.error ?? 'Glue refused that, and gave no reason.', !r.ok));
    }
    if (m.id != null) send({ id: m.id, error: { code: -32601, message: 'Method not found' } });
  }
  return { handle };
}

/** A call to Glue's own server on this computer, with the login's toolbox key. Null when it can't be reached. With
 *  `file` (the login's toolbox file), the port and key are read from it at every call, so a new key or port Glue
 *  wrote reaches a session that is already running. */
export function toolsCall({ port: p0, key: k0, file = null, fetch: f = fetch, timeout = 30_000 }) {
  return async (verb, args) => {
    let port = p0, key = k0;
    if (file) { try { ({ port, key } = JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return null; } }
    try {
      const res = await f(`http://127.0.0.1:${port}/tools/${verb}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-glue-tools-key': key },
        body: JSON.stringify(args ?? {}), signal: AbortSignal.timeout(timeout) });
      const body = await res.json().catch(() => null);
      return body && typeof body === 'object' ? body : { ok: false, error: `Glue answered ${res.status}.` };
    } catch { return null; }
  };
}

// Run as the server when started as a program (not when a test imports it).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // GLUE_TOOLS_FILE since registrations stopped carrying the key; GLUE_PORT and GLUE_TOOLS_KEY for one made before.
  const file = process.env.GLUE_TOOLS_FILE || null, port = Number(process.env.GLUE_PORT), key = process.env.GLUE_TOOLS_KEY ?? '';
  const server = createServer({ call: toolsCall({ port, key, file }), write: (line) => process.stdout.write(line + '\n'), cwd: process.cwd() });
  let last = Promise.resolve();
  readline.createInterface({ input: process.stdin }).on('line', (line) => { last = last.then(() => server.handle(line)).catch(() => {}); })
    .on('close', () => { last.finally(() => process.exit(0)); });
}
