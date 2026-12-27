const path = require('path');
const { applyAmplifyRuntimeEnv, resolveListenPort } = require('./lib/amplifyEnv');
applyAmplifyRuntimeEnv(__dirname);
require('dotenv').config();
require('dotenv').config({ path: path.join(__dirname, '.env.production') });
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const Client = require('./models/Client');
const User = require('./models/User');
const { getSeedData } = require('./seed');
const {
  toLocalISODate,
  round2,
  generateSchedule,
  validatePlanInput,
  buildPlanData,
  financialFieldsChanged,
  preservePaidInstallments
} = require('./lib/plan');
const { buildInvoicePdf, invoiceFileName } = require('./lib/invoicePdf');
const { connectWithAtlasFallback } = require('./lib/atlasConnect');
const { getCachedAtlasProbe } = require('./lib/atlasProbe');
const { sanitizeStartupError, healthPayload } = require('./lib/startup');
const {
  loadClient,
  saveLoadedClient,
  deleteClient
} = require('./lib/clientLookup');
const {
  SESSION_COOKIE,
  normalizeEmail,
  validateLoginInput,
  hashPassword,
  verifyPassword,
  signSession,
  verifySession,
  sessionCookieOptions,
  createRequireAuth
} = require('./lib/auth');

const app = express();
const PORT = resolveListenPort();
const DB_NAME = process.env.MONGODB_DB_NAME || 'installment_manager_v2';
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;
const loginAttempts = new Map();
let databaseReady = false;
let startupError = '';

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  if (!req.path.startsWith('/api/')) return next();
  if (req.path === '/api/auth/me' || req.path === '/api/auth/logout') return next();
  if (!isDatabaseReady()) {
    return res.status(503).json({ error: startupError || 'Database is not ready' });
  }
  next();
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function getSessionSecret() {
  return process.env.SESSION_SECRET;
}

const requireAuth = createRequireAuth(getSessionSecret);

function clientIp(req) {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isLoginBlocked(ip) {
  const record = loginAttempts.get(ip);
  if (!record) return false;
  if (Date.now() - record.startedAt > LOGIN_WINDOW_MS) {
    loginAttempts.delete(ip);
    return false;
  }
  return record.count >= LOGIN_MAX_ATTEMPTS;
}

function recordLoginFailure(ip) {
  const record = loginAttempts.get(ip);
  if (!record || Date.now() - record.startedAt > LOGIN_WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, startedAt: Date.now() });
    return;
  }
  record.count += 1;
}

function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}

function isDatabaseReady() {
  return databaseReady && mongoose.connection.readyState === 1;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return;
  await connectWithAtlasFallback(mongoose, process.env.MONGODB_URI, DB_NAME);
  console.log('Connected to MongoDB');
}

async function seedDefaultUser() {
  const email = normalizeEmail(process.env.AUTH_EMAIL);
  const password = String(process.env.AUTH_PASSWORD || '');
  if (!email || !password) {
    console.warn('AUTH_EMAIL or AUTH_PASSWORD is missing; default login was not created');
    return;
  }

  const existing = await User.findOne({ email });
  if (existing) return;

  await User.create({
    email,
    passwordHash: await hashPassword(password)
  });
  console.log('Default login user is ready');
}

app.post('/api/auth/login', async (req, res) => {
  try {
    const ip = clientIp(req);
    if (isLoginBlocked(ip)) {
      return res.status(429).json({ error: 'Too many login attempts. Try again later.' });
    }

    const parsed = validateLoginInput(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const user = await User.findOne({ email: parsed.values.email });
    const passwordOk = user ? await verifyPassword(parsed.values.password, user.passwordHash) : false;
    if (!user || !passwordOk) {
      recordLoginFailure(ip);
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    clearLoginFailures(ip);
    const token = signSession(user.email, getSessionSecret());
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    res.json({ email: user.email });
  } catch (error) {
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: 0 });
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const session = verifySession(req.cookies?.[SESSION_COOKIE], getSessionSecret());
  if (!session) return res.status(401).json({ error: 'Please sign in' });
  res.json({ email: session.email });
});

app.use('/api/clients', requireAuth);

app.get('/api/clients', async (req, res) => {
  try {
    const clients = await Client.find().sort({ createdAt: -1 });
    res.json(clients);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/clients/:id', async (req, res) => {
  try {
    const loaded = await loadClient(Client, req.params.id);
    if (!loaded) return res.status(404).json({ error: 'Client not found' });
    res.json(loaded.client);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/clients/:id/invoice.pdf', async (req, res) => {
  try {
    const loaded = await loadClient(Client, req.params.id);
    if (!loaded) return res.status(404).json({ error: 'Client not found' });
    const client = loaded.client;

    const { buffer, summary } = await buildInvoicePdf(client.toObject());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${invoiceFileName(client, summary)}"`);
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/clients', async (req, res) => {
  try {
    const parsed = validatePlanInput(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const client = new Client(buildPlanData(parsed.values));
    await client.save();
    res.status(201).json(client);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/clients/:id', async (req, res) => {
  try {
    const loaded = await loadClient(Client, req.params.id);
    if (!loaded) return res.status(404).json({ error: 'Client not found' });
    const client = loaded.client;

    const parsed = validatePlanInput(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const values = parsed.values;
    client.customer = values.customer;
    client.item = values.item;

    if (financialFieldsChanged(client, values)) {
      const rebuilt = buildPlanData(values, client.dueDay || 10);
      const preserved = preservePaidInstallments(client.schedule, rebuilt.schedule);
      if (preserved.error) return res.status(400).json({ error: preserved.error });

      client.price = rebuilt.price;
      client.advance = rebuilt.advance;
      client.interestRate = rebuilt.interestRate;
      client.months = rebuilt.months;
      client.financed = rebuilt.financed;
      client.interestAmount = rebuilt.interestAmount;
      client.totalPayable = rebuilt.totalPayable;
      client.perMonth = rebuilt.perMonth;
      client.purchaseDate = rebuilt.purchaseDate;
      client.schedule = preserved.schedule;
      client.markModified('schedule');
    }

    const saved = await saveLoadedClient(Client, loaded);
    if (!saved) return res.status(404).json({ error: 'Client not found' });
    res.json(saved);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/clients/:id/schedule/:scheduleIndex', async (req, res) => {
  try {
    const { id, scheduleIndex } = req.params;
    const loaded = await loadClient(Client, id);
    if (!loaded) return res.status(404).json({ error: 'Client not found' });
    const client = loaded.client;

    const index = Number(scheduleIndex);
    if (Number.isNaN(index) || index < 0 || index >= client.schedule.length) {
      return res.status(400).json({ error: 'Invalid schedule index' });
    }

    const paid = typeof req.body?.paid === 'boolean' ? req.body.paid : true;
    client.schedule[index].paid = paid;
    client.schedule[index].paidAt = paid ? toLocalISODate(new Date()) : undefined;
    client.markModified('schedule');

    const saved = await saveLoadedClient(Client, loaded);
    if (!saved) return res.status(404).json({ error: 'Client not found' });
    res.json(saved);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/clients/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const client = await deleteClient(Client, id);
    if (!client) return res.status(404).json({ error: 'Client not found' });
    res.json({ message: 'Client deleted successfully', client });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/clients/seed', async (req, res) => {
  try {
    const defaultClients = getSeedData();

    const v2Clients = defaultClients.map(c => {
      const price = c.perMonth * c.totalEmi;
      const advance = 0;
      const interestRate = 0;
      const financed = price - advance;
      const interestAmount = financed * (interestRate / 100);
      const totalPayable = financed + interestAmount;
      const perMonth = totalPayable / c.totalEmi;

      const schedule = generateSchedule({
        purchaseDate: c.date,
        dueDay: 10,
        months: c.totalEmi,
        perMonth,
        advance
      });

      for (let i = 0; i < c.paid && i < schedule.length; i++) {
        schedule[i].paid = true;
        schedule[i].paidAt = toLocalISODate(new Date());
      }

      return {
        customer: c.name,
        item: c.item,
        price: round2(price),
        advance,
        interestRate,
        months: c.totalEmi,
        financed: round2(financed),
        interestAmount: round2(interestAmount),
        totalPayable: round2(totalPayable),
        perMonth: round2(perMonth),
        purchaseDate: c.date,
        dueDay: 10,
        schedule
      };
    });

    await Client.deleteMany({});
    const inserted = await Client.insertMany(v2Clients);

    res.json({ message: `Seeded ${inserted.length} clients into V2`, clients: inserted });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/clients/mubeen/add-june-2026', async (req, res) => {
  try {
    const client = await Client.findOne({ customer: 'Mubeen' });
    if (!client) {
      return res.status(404).json({ error: 'Mubeen not found' });
    }

    if (client.schedule.some(s => s.date === '2026-06-10')) {
      return res.status(400).json({ error: 'June 2026 EMI already exists' });
    }

    client.schedule.push({
      installment: client.schedule.length + 1,
      date: '2026-06-10',
      amount: client.perMonth,
      paid: false,
      paidAt: undefined
    });

    client.months = client.schedule.length;
    client.markModified('schedule');

    await client.save();

    res.json({
      message: 'June 2026 EMI added (unpaid)',
      client
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/health', async (req, res) => {
  const ready = isDatabaseReady();
  const payload = healthPayload({
    databaseReady: ready,
    startupError,
    atlas: ready ? undefined : await getCachedAtlasProbe(process.env.MONGODB_URI)
  });
  res.status(ready ? 200 : 503).json(payload);
});

async function start() {
  app.listen(PORT, () => {
    console.log(`V2 Server running on http://localhost:${PORT}`);
  });

  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    startupError = 'SESSION_SECRET must be set to a long random value';
    console.error('Server startup failed:', startupError);
    return;
  }

  while (!isDatabaseReady()) {
    try {
      await connectDatabase();
      await seedDefaultUser();
      databaseReady = true;
      startupError = '';
    } catch (err) {
      databaseReady = false;
      startupError = sanitizeStartupError(err);
      console.error('Server startup failed:', startupError);
      await sleep(5000);
    }
  }
}

start();
