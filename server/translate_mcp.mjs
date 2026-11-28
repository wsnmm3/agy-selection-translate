import { createHash } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CSS_PATH = join(ROOT, 'src', 'translate.css');
const JS_PATH = join(ROOT, 'src', 'translate-inject.js');
const PID_FILE = join(ROOT, '.daemon.pid');
const VER = '2.0.1';
const STYLE_ID = 'ag-sel-translate-style';

const ARGS = process.argv.slice(2);
const IS_DAEMON = ARGS.includes('--daemon');
const IS_STOP = ARGS.includes('--stop');

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readDaemonPid() {
  if (!existsSync(PID_FILE)) return null;
  const raw = readFileSync(PID_FILE, 'utf8').trim();
  const pid = Number(raw);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function cleanupPidFile() {
  try {
    if (existsSync(PID_FILE) && readDaemonPid() === process.pid) {
      unlinkSync(PID_FILE);
    }
  } catch {}
}

if (IS_STOP) {
  const pid = readDaemonPid();
  if (pid && isPidAlive(pid)) {
    try { process.kill(pid, 'SIGTERM'); } catch {}
  }
  try { if (existsSync(PID_FILE)) unlinkSync(PID_FILE); } catch {}
  process.exit(0);
}

if (IS_DAEMON) {
  const existing = readDaemonPid();
  if (existing && existing !== process.pid && isPidAlive(existing)) {
    process.exit(0);
  }
  try { writeFileSync(PID_FILE, String(process.pid), 'utf8'); } catch {}
  process.on('exit', cleanupPidFile);
  process.on('SIGINT', () => { cleanupPidFile(); process.exit(0); });
  process.on('SIGTERM', () => { cleanupPidFile(); process.exit(0); });
}

function calcBundleHash(cssText, jsText) {
  return createHash('sha1').update(cssText).update('\0').update(jsText).digest('hex').slice(0, 12);
}

let lastStatus = {
  ok: true,
  version: VER,
  injectedCount: 0,
  lastCheckAt: null,
  lastError: 'ok',
};

function getAgyCdpPort() {
  const portFile = join(process.env.APPDATA || '', 'Antigravity', 'DevToolsActivePort');
  if (!existsSync(portFile)) return null;
  const first = readFileSync(portFile, 'utf8').split(/\r?\n/)[0]?.trim();
  const port = Number(first);
  return Number.isInteger(port) && port > 0 ? port : null;
}

function cdpRpc(ws, method, params = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const id = Math.floor(Math.random() * 1e6) + 1;
    const timer = setTimeout(() => rejectPromise(new Error(`${method} timeout`)), 4000);
    const onMsg = (ev) => {
      try {
        const obj = JSON.parse(ev.data);
        if (obj.id === id) {
          clearTimeout(timer);
          ws.removeEventListener('message', onMsg);
          if (obj.error) rejectPromise(new Error(obj.error.message || 'CDP error'));
          else resolvePromise(obj.result);
        }
      } catch {}
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function injectIntoPage(wsUrl, cssText, jsText, hash, force = false) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('WS connect timeout')), 3000);
    ws.onopen = () => { clearTimeout(t); res(); };
    ws.onerror = () => { clearTimeout(t); rej(new Error('WS connect error')); };
  });
  try {
    const check = await cdpRpc(ws, 'Runtime.evaluate', {
      returnByValue: true,
      expression: `Boolean(window.__ag_sel_translate_hash === ${JSON.stringify(hash)} && document.getElementById(${JSON.stringify(STYLE_ID)}))`,
    });
    if (!force && check?.result?.value === true) return false;

    const payload = `(() => {
      let st = document.getElementById(${JSON.stringify(STYLE_ID)});
      if (!st) {
        st = document.createElement('style');
        st.id = ${JSON.stringify(STYLE_ID)};
        (document.head || document.documentElement).appendChild(st);
      }
      st.textContent = ${JSON.stringify(cssText)};
    })();\n${jsText}\nwindow.__ag_sel_translate_hash = ${JSON.stringify(hash)};`;
    await cdpRpc(ws, 'Runtime.evaluate', { returnByValue: false, expression: payload });
    return true;
  } finally {
    try { ws.close(); } catch {}
  }
}

async function syncAllPages(force = false) {
  const port = getAgyCdpPort();
  if (!port) {
    lastStatus = { ...lastStatus, lastCheckAt: new Date().toISOString(), lastError: 'DevToolsActivePort not found' };
    return lastStatus;
  }
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2500) });
  if (!res.ok) throw new Error(`CDP HTTP ${res.status}`);
  const list = await res.json();
  const pages = list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl && /Antigravity/i.test(t.title || '') && !String(t.url || '').startsWith('data:'));
  const cssText = readFileSync(CSS_PATH, 'utf8');
  const jsText = readFileSync(JS_PATH, 'utf8');
  const hash = calcBundleHash(cssText, jsText);

  let count = 0;
  for (const p of pages) {
    try {
      const changed = await injectIntoPage(p.webSocketDebuggerUrl, cssText, jsText, hash, force);
      if (changed) count++;
    } catch {}
  }
  lastStatus = {
    ok: true,
    version: VER,
    injectedCount: pages.length,
    updatedThisTick: count,
    lastCheckAt: new Date().toISOString(),
    lastError: 'ok',
  };
  return lastStatus;
}

const TOOLS = [
  {
    name: 'translate_status',
    description: '查看 agy-selection-translate 独立划词翻译插件的当前 CDP 注入状态。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'translate_reinject',
    description: '强制向所有 Antigravity 窗口重新注入划词翻译浮窗脚本与样式。',
    inputSchema: { type: 'object', properties: {} },
  },
];

if (!IS_DAEMON) {
  const send = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let req;
    try { req = JSON.parse(trimmed); } catch { return; }

    if (req.method === 'initialize') {
      return send({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'agy-selection-translate', version: VER },
        },
      });
    }
    if (req.method === 'notifications/initialized') return;
    if (req.method === 'tools/list') {
      return send({ jsonrpc: '2.0', id: req.id, result: { tools: TOOLS } });
    }
    if (req.method === 'tools/call') {
      try {
        const name = req.params?.name;
        if (name === 'translate_status') {
          const st = await syncAllPages(false);
          return send({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(st, null, 2) }] } });
        }
        if (name === 'translate_reinject') {
          const st = await syncAllPages(true);
          return send({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(st, null, 2) }] } });
        }
        return send({ jsonrpc: '2.0', id: req.id, result: { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] } });
      } catch (err) {
        return send({ jsonrpc: '2.0', id: req.id, result: { isError: true, content: [{ type: 'text', text: err?.message || String(err) }] } });
      }
    }
    if (req.id !== undefined) {
      send({ jsonrpc: '2.0', id: req.id, error: { code: -32601, message: `Unsupported method: ${req.method}` } });
    }
  });
}

let busy = false;
syncAllPages(false).catch(() => {});
setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    await syncAllPages(false);
  } catch (err) {
    lastStatus = { ...lastStatus, lastCheckAt: new Date().toISOString(), lastError: err?.message || String(err) };
  } finally {
    busy = false;
  }
}, 2000);
