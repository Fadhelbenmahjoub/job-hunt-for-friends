import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.BROWSER_PORT || 7788);
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = process.env.BROWSER_TOKEN || fs.readFileSync(path.join(__dirname, '.token'), 'utf8').trim();

const [command, ...args] = process.argv.slice(2);

function usage() {
  console.log(`Usage:
  node cli.mjs health
  node cli.mjs state
  node cli.mjs goto <url>
  node cli.mjs back | forward | reload
  node cli.mjs text [maxChars]
  node cli.mjs html [maxChars]
  node cli.mjs shot [name] [full]
  node cli.mjs snapshot [name] [full]
  node cli.mjs pdf [name] [path]
  node cli.mjs click <selector> [force]
  node cli.mjs clicknth <selector> <index> [force]
  node cli.mjs fill <selector> <value>
  node cli.mjs type <selector> <value>
  node cli.mjs select <selector> <value|label:Label>
  node cli.mjs cookies <cookies.json>
  node cli.mjs setfiles <selector> <file> [file...]
  node cli.mjs press <key>
  node cli.mjs wait <ms>
  node cli.mjs waitfor <selector>
  node cli.mjs eval <javascript>
  node cli.mjs tabs
  node cli.mjs use <index>
  node cli.mjs closTab <index>`);
  process.exit(1);
}

async function call(method, route, body) {
  const response = await fetch(`${BASE}${route}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-browser-token': TOKEN,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    console.error(JSON.stringify(data, null, 2));
    process.exit(1);
  }
  return data;
}

try {
  switch (command) {
    case 'health':
      console.log(JSON.stringify(await call('GET', '/health'), null, 2));
      break;

    case 'state':
      console.log(JSON.stringify(await call('GET', '/state'), null, 2));
      break;

    case 'goto':
      if (!args[0]) usage();
      console.log(JSON.stringify(await call('POST', '/goto', { url: args[0] }), null, 2));
      break;

    case 'back':
      console.log(JSON.stringify(await call('POST', '/back'), null, 2));
      break;

    case 'forward':
      console.log(JSON.stringify(await call('POST', '/forward'), null, 2));
      break;

    case 'reload':
      console.log(JSON.stringify(await call('POST', '/reload'), null, 2));
      break;

    case 'text': {
      const data = await call('POST', '/text', { maxChars: Number(args[0] || 50000) });
      console.log(data.text);
      break;
    }

    case 'html': {
      const data = await call('POST', '/html', { maxChars: Number(args[0] || 200000) });
      console.log(data.html);
      break;
    }

    case 'shot':
    case 'screenshot': {
      const data = await call('POST', '/screenshot', {
        name: args[0],
        fullPage: args[1] === 'full',
      });
      console.log(data.path);
      break;
    }

    case 'snapshot': {
      const data = await call('POST', '/snapshot', {
        name: args[0],
        fullPage: args[1] === 'full',
      });
      console.log(JSON.stringify(data, null, 2));
      break;
    }

    case 'pdf': {
      const data = await call('POST', '/pdf', {
        name: args[0],
        path: args[1],
      });
      console.log(JSON.stringify(data, null, 2));
      break;
    }

    case 'click': {
      if (!args[0]) usage();
      console.log(JSON.stringify(await call('POST', '/click', {
        selector: args[0],
        force: args[1] === 'force',
      }), null, 2));
      break;
    }

    case 'fill': {
      if (!args[0]) usage();
      console.log(JSON.stringify(await call('POST', '/fill', {
        selector: args[0],
        value: args.slice(1).join(' '),
      }), null, 2));
      break;
    }

    case 'clicknth': {
      if (!args[0] || args[1] === undefined) usage();
      console.log(JSON.stringify(await call('POST', '/clickNth', {
        selector: args[0],
        index: Number(args[1]),
        force: args[2] === 'force',
      }), null, 2));
      break;
    }

    case 'type': {
      if (!args[0]) usage();
      console.log(JSON.stringify(await call('POST', '/type', {
        selector: args[0],
        value: args.slice(1).join(' '),
      }), null, 2));
      break;
    }

    case 'select': {
      if (!args[0] || args[1] === undefined) usage();
      const option = args[1].startsWith('label:') ? { label: args[1].slice(6) } : { value: args[1] };
      console.log(JSON.stringify(await call('POST', '/select', {
        selector: args[0],
        ...option,
      }), null, 2));
      break;
    }

    case 'press': {
      if (!args[0]) usage();
      console.log(JSON.stringify(await call('POST', '/press', { key: args[0] }), null, 2));
      break;
    }

    case 'setfiles': {
      if (!args[0] || !args[1]) usage();
      console.log(JSON.stringify(await call('POST', '/setFiles', {
        selector: args[0],
        files: args.slice(1),
      }), null, 2));
      break;
    }

    case 'cookies': {
      if (!args[0]) usage();
      const cookies = JSON.parse(fs.readFileSync(args[0], 'utf8'));
      console.log(JSON.stringify(await call('POST', '/cookies', { cookies }), null, 2));
      break;
    }

    case 'wait': {
      console.log(JSON.stringify(await call('POST', '/wait', { ms: Number(args[0] || 1000) }), null, 2));
      break;
    }

    case 'waitfor': {
      if (!args[0]) usage();
      console.log(JSON.stringify(await call('POST', '/waitFor', { selector: args[0] }), null, 2));
      break;
    }

    case 'eval': {
      if (!args[0]) usage();
      console.log(JSON.stringify(await call('POST', '/eval', { script: args.join(' ') }), null, 2));
      break;
    }

    case 'tabs':
      console.log(JSON.stringify(await call('GET', '/tabs'), null, 2));
      break;

    case 'use': {
      if (!args[0]) usage();
      console.log(JSON.stringify(await call('POST', '/use', { index: Number(args[0]) }), null, 2));
      break;
    }

    case 'closeTab':
    case 'closetab': {
      console.log(JSON.stringify(await call('POST', '/closeTab', {
        index: args[0] === undefined ? undefined : Number(args[0]),
      }), null, 2));
      break;
    }

    default:
      usage();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
