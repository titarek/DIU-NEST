import dotenv from 'dotenv';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initSchema, query } from './db.js';
import { seedDatabase } from './seed.js';
import { startCycleScheduler } from './services/cycleSchedulerService.js';

if (fs.existsSync('.env.local')) {
  dotenv.config({ path: '.env.local' });
}
dotenv.config();

import authRoutes from './routes/auth.js';
import hallsRoutes from './routes/halls.js';
import cyclesRoutes from './routes/cycles.js';
import applicationsRoutes from './routes/applications.js';
import paymentsRoutes from './routes/payments.js';
import requestsRoutes from './routes/requests.js';
import noticesRoutes from './routes/notices.js';
import inquiriesRoutes from './routes/inquiries.js';
import auditLogsRoutes from './routes/auditLogs.js';
import adminRoutes from './routes/admin.js';
import profileRoutes from './routes/profile.js';
import verificationRoutes from './routes/verification.js';
import notificationsRoutes from './routes/notifications.js';
import seatsRoutes from './routes/seats.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
    credentials: true
  })
);
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({
      status: 'ok',
      service: 'diu-nest-backend',
      database: 'postgresql-connected',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      status: 'degraded',
      service: 'diu-nest-backend',
      database: 'postgresql-disconnected',
      error: err.message,
      timestamp: new Date().toISOString()
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/halls', hallsRoutes);
app.use('/api/cycles', cyclesRoutes);
app.use('/api/applications', applicationsRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/requests', requestsRoutes);
app.use('/api/notices', noticesRoutes);
app.use('/api/inquiries', inquiriesRoutes);
app.use('/api/audit-logs', auditLogsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/verification', verificationRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/seats', seatsRoutes);

// Serve built frontend in production when dist/ is present (e.g. single Render Web Service)
const distDir = path.resolve(__dirname, '../dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api).*/, (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use('/api', (req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found.` });
});

app.use((err, req, res, _next) => {
  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

async function start() {
  try {
    await initSchema();
    await seedDatabase();
    console.log('PostgreSQL schema initialized and seeded.');
    startCycleScheduler(60000);
  } catch (err) {
    console.error('PostgreSQL connection/init failed:', err.message);
    console.error('Ensure DATABASE_URL is set and PostgreSQL is reachable.');
  }

  app.listen(PORT, () => {
    console.log(`DIU Nest Backend API listening on http://localhost:${PORT}`);
  });
}

start();
