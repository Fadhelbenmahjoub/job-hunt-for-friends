import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.BROWSER_PORT || 7788);
const HOST = '127.0.0.1';
const PROFILE_DIR = path.join(__dirname, 'profile');
const SHOT_DIR = path.join(__dirname, 'screenshots');
const TOKEN_FILE = path.join(__dirname, '.token');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

const executablePath = CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!executablePath) {
  console.error('No Chrome or Edge executable found. Set CHROME_PATH.');
  process.exit(1);
}

fs.mkdirSync(PROFILE_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

let token = process.env.BROWSER_TOKEN;
if (!token) {
  if (fs.existsSync(TOKEN_FILE)) {
    token = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  } else {
    token = crypto.randomBytes(24).toString('hex');
    fs.writeFileSync(TOKEN_FILE, token, { mode: 0o600 });
  }
}

const context = await chromium.launchPersistentContext(PROFILE_DIR, {
  executablePath,
  headless: false,
  ignoreHTTPSErrors: true,
  viewport: null,
  args: [
    '--start-maximized',
    '--ignore-certificate-errors',
    '--disable-features=BlockInsecurePrivateNetworkRequests',
    '--disable-blink-features=AutomationControlled',
  ],
});

await context.addInitScript(() => {
  Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
});

let pages = context.pages();
let activeIndex = Math.max(0, pages.length - 1);
let activePage = pages[activeIndex];

if (!activePage) {
  activePage = await context.newPage();
  pages = [activePage];
  activeIndex = 0;
}

activePage.setDefaultTimeout(20000);

context.on('page', (page) => {
  if (!pages.includes(page)) pages.push(page);
  activeIndex = pages.indexOf(page);
  activePage = page;
  activePage.setDefaultTimeout(20000);
});

function json(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function text(res, status, data, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2_000_000) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function authorized(req) {
  return req.headers['x-browser-token'] === token;
}

async function pageInfo(page, index) {
  let title = '';
  try {
    title = await page.title();
  } catch {}
  return { index, url: page.url(), title };
}

/**
 * page.goto that survives a navigation the site itself replaces.
 *
 * bayt.com answers /en/mycvs/ with a client-side redirect; Playwright reports the
 * aborted first navigation as `net::ERR_ABORTED` even though the tab lands on the
 * right page. Rethrowing that made every bayt tool fail with UPSTREAM_UNAVAILABLE
 * (2026-11-19). Only ERR_ABORTED is forgiven, and only after the page settles: any
 * other navigation error is still a real failure.
 */
async function safeGoto(page, url, waitUntil, timeout) {
  try {
    await page.goto(url, {
      waitUntil: waitUntil || 'domcontentloaded',
      timeout: timeout || 60000,
    });
  } catch (error) {
    const message = String(error?.message ?? error);
    if (!/ERR_ABORTED/.test(message)) throw error;
    await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
  }
}

async function currentPage() {
  // The browser is the only source of truth for which tabs exist: the in-memory
  // array keeps closed pages, which used to hide real tabs and shift indices.
  const live = context.pages().filter((candidate) => !candidate.isClosed());
  if (live.length > 0) pages = live;
  if (!activePage || activePage.isClosed() || !pages.includes(activePage)) {
    activeIndex = Math.max(0, Math.min(activeIndex, pages.length - 1));
    activePage = pages[activeIndex];
  } else {
    activeIndex = pages.indexOf(activePage);
  }
  if (!activePage) {
    activePage = await context.newPage();
    pages = [activePage];
    activeIndex = 0;
  }
  return activePage;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);

  if (url.pathname === '/health') {
    const page = await currentPage();
    return json(res, 200, {
      ok: true,
      authRequired: true,
      browser: path.basename(executablePath),
      url: page.url(),
      title: await page.title().catch(() => ''),
    });
  }

  if (!authorized(req)) {
    return json(res, 401, { ok: false, error: 'Missing or invalid x-browser-token' });
  }

  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    const page = await currentPage();

    switch (`${req.method} ${url.pathname}`) {
      case 'GET /state': {
        await currentPage();
        const tabs = await Promise.all(pages.map((p, i) => pageInfo(p, i)));
        return json(res, 200, {
          ok: true,
          activeIndex,
          url: page.url(),
          title: await page.title().catch(() => ''),
          tabs,
        });
      }

      case 'POST /goto': {
        if (!body.url) return json(res, 400, { ok: false, error: 'url is required' });
        await safeGoto(page, body.url, body.waitUntil, body.timeout);
        return json(res, 200, {
          ok: true,
          url: page.url(),
          title: await page.title().catch(() => ''),
        });
      }

      case 'POST /back': {
        await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 });
        return json(res, 200, { ok: true, url: page.url(), title: await page.title().catch(() => '') });
      }

      case 'POST /forward': {
        await page.goForward({ waitUntil: 'domcontentloaded', timeout: 30000 });
        return json(res, 200, { ok: true, url: page.url(), title: await page.title().catch(() => '') });
      }

      case 'POST /reload': {
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
        return json(res, 200, { ok: true, url: page.url(), title: await page.title().catch(() => '') });
      }

      case 'POST /click': {
        if (!body.selector) return json(res, 400, { ok: false, error: 'selector is required' });
        const locator = page.locator(body.selector).first();
        await locator.click({ timeout: body.timeout || 20000, force: !!body.force });
        return json(res, 200, { ok: true, url: page.url() });
      }

      case 'POST /clickNth': {
        if (!body.selector) return json(res, 400, { ok: false, error: 'selector is required' });
        const index = Number(body.index || 0);
        if (!Number.isInteger(index) || index < 0) return json(res, 400, { ok: false, error: 'invalid index' });
        await page.locator(body.selector).nth(index).click({ timeout: body.timeout || 20000, force: !!body.force });
        return json(res, 200, { ok: true, index, url: page.url() });
      }

      case 'POST /fill': {
        if (!body.selector) return json(res, 400, { ok: false, error: 'selector is required' });
        const locator = page.locator(body.selector).first();
        await locator.fill(String(body.value ?? ''), { timeout: body.timeout || 20000 });
        return json(res, 200, { ok: true, selector: body.selector });
      }

      case 'POST /type': {
        if (!body.selector) return json(res, 400, { ok: false, error: 'selector is required' });
        const locator = page.locator(body.selector).first();
        await locator.click({ timeout: 20000 });
        await locator.pressSequentially(String(body.value ?? ''), { delay: body.delay || 30 });
        return json(res, 200, { ok: true, selector: body.selector });
      }

      case 'POST /select': {
        if (!body.selector) return json(res, 400, { ok: false, error: 'selector is required' });
        const locator = page.locator(body.selector).first();
        // `options` is a list of {value} / {label} for a <select multiple>; otherwise one label or value.
        const option = Array.isArray(body.options) ? body.options : body.label ? { label: body.label } : body.value;
        await locator.selectOption(option, { timeout: body.timeout || 20000 });
        return json(res, 200, { ok: true, selector: body.selector });
      }

      case 'POST /pdf': {
        const rawName = body.name || `page-${Date.now()}.pdf`;
        const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9_.-]/g, '_');
        const fileName = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
        const requestedPath = body.path ? path.resolve(body.path) : path.join(SHOT_DIR, fileName);
        fs.mkdirSync(path.dirname(requestedPath), { recursive: true });
        const cdp = await page.context().newCDPSession(page);
        const result = await cdp.send('Page.printToPDF', {
          printBackground: true,
          paperWidth: 8.27,
          paperHeight: 11.69,
          marginTop: 0.4,
          marginBottom: 0.4,
          marginLeft: 0.4,
          marginRight: 0.4,
        });
        fs.writeFileSync(requestedPath, Buffer.from(result.data, 'base64'));
        await cdp.detach();
        return json(res, 200, {
          ok: true,
          path: requestedPath,
          url: page.url(),
          title: await page.title().catch(() => ''),
        });
      }

      case 'POST /cookies': {
        if (!Array.isArray(body.cookies)) {
          return json(res, 400, { ok: false, error: 'cookies array is required' });
        }
        await context.addCookies(body.cookies);
        return json(res, 200, { ok: true, count: body.cookies.length, url: page.url() });
      }

      case 'POST /exportCookies': {
        // Save the signed-in browser's cookies for one site straight to a jar
        // file. Values are written to disk only and never returned.
        const site = String(body.url || '');
        const file = body.file ? path.resolve(String(body.file)) : '';
        if (!/^https:\/\//.test(site)) return json(res, 400, { ok: false, error: 'url (https) is required' });
        if (!/-cookies\.json$/.test(file) || path.basename(path.dirname(file)) !== 'sessions') {
          return json(res, 400, { ok: false, error: 'file must be <data>\\sessions\\<portal>-cookies.json' });
        }
        const wanted = Array.isArray(body.names) ? body.names.map(String) : null;
        const cookies = (await context.cookies(site))
          .filter((cookie) => !wanted || wanted.includes(cookie.name))
          .map((cookie) => ({
            name: cookie.name,
            value: cookie.value,
            domain: cookie.domain,
            path: cookie.path,
            httpOnly: cookie.httpOnly,
            secure: cookie.secure,
            ...(cookie.expires > 0 ? { expirationDate: Math.floor(cookie.expires) } : {}),
          }));
        if (cookies.length === 0) return json(res, 404, { ok: false, error: 'no matching cookies in the browser' });
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `${JSON.stringify(cookies, null, 2)}\n`, 'utf8');
        return json(res, 200, { ok: true, file, count: cookies.length, names: cookies.map((cookie) => cookie.name) });
      }

      case 'POST /setFiles': {
        if (!body.selector) return json(res, 400, { ok: false, error: 'selector is required' });
        const files = Array.isArray(body.files) ? body.files : [body.path];
        if (!files[0]) return json(res, 400, { ok: false, error: 'files are required' });
        await page.locator(body.selector).first().setInputFiles(files, { timeout: body.timeout || 30000 });
        return json(res, 200, { ok: true, selector: body.selector, files });
      }

      case 'POST /press': {
        if (!body.key) return json(res, 400, { ok: false, error: 'key is required' });
        await page.keyboard.press(body.key);
        return json(res, 200, { ok: true, key: body.key });
      }

      case 'POST /wait': {
        await page.waitForTimeout(Math.min(Number(body.ms || 1000), 60000));
        return json(res, 200, { ok: true });
      }

      case 'POST /waitFor': {
        if (!body.selector) return json(res, 400, { ok: false, error: 'selector is required' });
        await page.waitForSelector(body.selector, { timeout: body.timeout || 30000, state: body.state || 'visible' });
        return json(res, 200, { ok: true, selector: body.selector });
      }

      case 'POST /eval': {
        if (!body.script) return json(res, 400, { ok: false, error: 'script is required' });
        const result = await page.evaluate(body.script);
        return json(res, 200, { ok: true, result });
      }

      case 'POST /text': {
        const value = await page.locator('body').innerText({ timeout: 20000 });
        const max = Number(body.maxChars || 50000);
        return json(res, 200, {
          ok: true,
          url: page.url(),
          title: await page.title().catch(() => ''),
          text: value.slice(0, max),
          truncated: value.length > max,
        });
      }

      case 'POST /html': {
        const value = await page.content();
        const max = Number(body.maxChars || 200000);
        return json(res, 200, {
          ok: true,
          url: page.url(),
          title: await page.title().catch(() => ''),
          html: value.slice(0, max),
          truncated: value.length > max,
        });
      }

      case 'POST /screenshot': {
        const rawName = body.name || `shot-${Date.now()}.png`;
        const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9_.-]/g, '_');
        const fileName = safeName.toLowerCase().endsWith('.png') ? safeName : `${safeName}.png`;
        const filePath = path.join(SHOT_DIR, fileName);
        await page.screenshot({ path: filePath, fullPage: !!body.fullPage });
        return json(res, 200, {
          ok: true,
          path: filePath,
          url: page.url(),
          title: await page.title().catch(() => ''),
        });
      }

      case 'POST /snapshot': {
        const rawName = body.name || `snapshot-${Date.now()}.png`;
        const safeName = path.basename(rawName).replace(/[^a-zA-Z0-9_.-]/g, '_');
        const fileName = safeName.toLowerCase().endsWith('.png') ? safeName : `${safeName}.png`;
        const filePath = path.join(SHOT_DIR, fileName);
        await page.screenshot({ path: filePath, fullPage: !!body.fullPage });
        const value = await page.locator('body').innerText({ timeout: 20000 });
        const max = Number(body.maxChars || 30000);
        return json(res, 200, {
          ok: true,
          path: filePath,
          url: page.url(),
          title: await page.title().catch(() => ''),
          text: value.slice(0, max),
          truncated: value.length > max,
        });
      }

      case 'GET /tabs': {
        await currentPage();
        console.log(`[tabs] ${context.pages().length} pages: ${context.pages().map((p) => p.url()).join(' | ')}`);
        const tabs = await Promise.all(pages.map((p, i) => pageInfo(p, i)));
        return json(res, 200, { ok: true, activeIndex, tabs });
      }

      case 'POST /use': {
        await currentPage();
        const index = Number(body.index);
        if (!Number.isInteger(index) || index < 0 || index >= pages.length) {
          return json(res, 400, { ok: false, error: 'invalid tab index' });
        }
        activeIndex = index;
        activePage = pages[index];
        return json(res, 200, {
          ok: true,
          activeIndex,
          url: activePage.url(),
          title: await activePage.title().catch(() => ''),
        });
      }

      case 'POST /newTab': {
        const created = await context.newPage();
        created.setDefaultTimeout(20000);
        if (body.url) {
          await safeGoto(created, body.url, body.waitUntil, body.timeout);
        }
        return json(res, 200, {
          ok: true,
          activeIndex,
          url: created.url(),
          title: await created.title().catch(() => ''),
        });
      }

      case 'POST /closeTab': {
        const index = body.index === undefined ? activeIndex : Number(body.index);
        if (!Number.isInteger(index) || index < 0 || index >= pages.length) {
          return json(res, 400, { ok: false, error: 'invalid tab index' });
        }
        const closing = pages[index];
        await closing.close();
        pages = pages.filter((p) => !p.isClosed());
        activeIndex = Math.max(0, Math.min(index, pages.length - 1));
        activePage = pages[activeIndex] || await context.newPage();
        if (pages.length === 0) {
          pages = [activePage];
          activeIndex = 0;
        }
        return json(res, 200, { ok: true, activeIndex });
      }

      default:
        return json(res, 404, { ok: false, error: `Unknown route: ${req.method} ${url.pathname}` });
    }
  } catch (error) {
    return json(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`job-browser listening on http://${HOST}:${PORT}`);
  console.log(`token file: ${TOKEN_FILE}`);
});

async function shutdown() {
  server.close();
  await context.close().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
