// Local server for the Campus Night Mode prototype.
//   npm start  ->  http://localhost:3000
//
// It serves the demo pages, stores the campus settings, and (only if you
// connect your Swiggy account) passes read-only requests to Swiggy's Food MCP
// server. It listens on this computer only.

import express from 'express';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CAMPUS, validateCampus } from './lib/campus.js';
import { SwiggyLive, httpError } from './lib/swiggy-live.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const FOOD_URL = process.env.SWIGGY_MCP_FOOD_URL || 'https://mcp.swiggy.com/food';
const CAMPUS_FILE = path.join(root, 'data', 'campus.json');

const live = new SwiggyLive({
  serverUrl: FOOD_URL,
  redirectUrl: `http://localhost:${PORT}/oauth/callback`,
});

const app = express();
app.disable('x-powered-by');

// Only answer requests addressed to this computer, so other websites can't
// reach the local API through DNS tricks (the live API returns your Swiggy
// addresses).
const allowedHosts = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
app.use((req, res, next) => {
  if (!allowedHosts.has(req.headers.host)) {
    return res.status(403).type('text').send('This server only answers on localhost.');
  }
  next();
});

// Requests that change something must carry the app's own header. Browsers
// won't let another website add it, so other pages can't trigger them.
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.get('x-night-mode') !== '1') {
    return res.status(403).json({ error: 'Missing app header.' });
  }
  next();
});

app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(root, 'public'), { extensions: ['html'] }));

// ---- Campus settings -------------------------------------------------------

async function loadCampus() {
  try {
    return validateCampus(JSON.parse(await readFile(CAMPUS_FILE, 'utf8')));
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`Ignoring ${CAMPUS_FILE}: ${err.message}`);
    return structuredClone(DEFAULT_CAMPUS);
  }
}

app.get('/api/campus', async (req, res) => {
  res.json(await loadCampus());
});

app.get('/api/campus/defaults', (req, res) => {
  res.json(DEFAULT_CAMPUS);
});

app.put('/api/campus', async (req, res) => {
  let campus;
  try {
    campus = validateCampus(req.body);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  await mkdir(path.dirname(CAMPUS_FILE), { recursive: true });
  await writeFile(CAMPUS_FILE, `${JSON.stringify(campus, null, 2)}\n`);
  res.json(campus);
});

// ---- Live Swiggy (read-only) -------------------------------------------------

const str = (value, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : undefined);
const nonNegative = (value) => {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(n) && n >= 0 ? n : undefined;
};
const compact = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== ''));

function required(value, name) {
  if (!value) throw httpError(400, `${name} is required.`);
  return value;
}

app.get('/api/live/status', (req, res) => {
  res.json(live.status());
});

app.post('/api/live/connect', async (req, res) => {
  res.json(await live.connect());
});

app.post('/api/live/disconnect', async (req, res) => {
  await live.disconnect();
  res.json(live.status());
});

app.get('/oauth/callback', async (req, res) => {
  try {
    await live.finishSignIn({
      code: str(req.query.code, 2000),
      state: str(req.query.state),
      error: str(req.query.error),
    });
    res.redirect('/?live=connected');
  } catch (err) {
    res.status(err.status || 500).type('html').send(messagePage('Swiggy sign-in failed', err.message));
  }
});

app.get('/api/live/addresses', async (req, res) => {
  res.json(await live.call('get_addresses', {}));
});

app.get('/api/live/restaurants', async (req, res) => {
  const query = required(str(req.query.query, 80), 'A search term');
  res.json(
    await live.call(
      'search_restaurants',
      compact({ query, addressId: str(req.query.addressId, 100), offset: nonNegative(req.query.offset) }),
    ),
  );
});

app.get('/api/live/menu', async (req, res) => {
  const restaurantId = required(str(req.query.restaurantId, 100), 'restaurantId');
  res.json(
    await live.call(
      'get_restaurant_menu',
      compact({
        restaurantId,
        addressId: str(req.query.addressId, 100),
        page: nonNegative(req.query.page),
        pageSize: 8,
      }),
    ),
  );
});

// All active orders on the signed-in account (placed in the Swiggy app).
app.get('/api/live/orders', async (req, res) => {
  res.json(await live.call('track_food_order', {}));
});

app.get('/api/live/track', async (req, res) => {
  const orderId = required(str(req.query.orderId, 100), 'orderId');
  res.json(await live.call('track_food_order', { orderId }));
});

app.get('/api/live/delivery-status', async (req, res) => {
  const orderId = required(str(req.query.orderId, 100), 'orderId');
  res.json(await live.call('get_food_delivery_status', { orderId }));
});

// ---- Errors -------------------------------------------------------------------

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

app.use((err, req, res, next) => {
  const status = err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error(err);
  if (req.path.startsWith('/api/')) return res.status(status).json({ error: err.message || 'Something went wrong.' });
  res.status(status).type('text').send(err.message || 'Something went wrong.');
});

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function messagePage(title, message) {
  return `<!doctype html><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<body style="font-family:system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 20px;line-height:1.5">
<h1 style="font-size:22px">${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p><a href="/">Back to the prototype</a></p></body>`;
}

const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`Campus Night Mode is running at http://localhost:${PORT}`);
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is busy. Start on another port, e.g.  PORT=3001 npm start  (PowerShell: $env:PORT=3001; npm start)`);
    process.exit(1);
  }
  throw err;
});
