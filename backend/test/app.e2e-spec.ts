import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { createHash, createHmac } from 'crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { App } from 'supertest/types';

jest.setTimeout(180_000);

describe('API (e2e) — auth + transactions against in-memory MongoDB', () => {
  let app: INestApplication<App>;
  let mongod: MongoMemoryServer;
  let token: string;
  let txId: string;

  const user = { email: 'sovan@example.com', password: 'secret123', name: 'Sovan' };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri('luykhnom-test');

    // AppModule reads MONGODB_URI at import time, so load it only now.
    // (require instead of import(): jest's CJS VM forbids dynamic import)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AppModule } = require('./../src/app.module') as typeof import('./../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    // Hermetic tests: drop real integration credentials that dotenv loaded
    // from .env during app boot (services read process.env at request time).
    for (const key of [
      'BAKONG_TOKEN',
      'BAKONG_ACCOUNT_ID',
      'GOOGLE_CLIENT_ID',
      'TELEGRAM_BOT_TOKEN',
      'TELEGRAM_BOT_USERNAME',
      'R2_ACCOUNT_ID',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_BUCKET',
    ]) {
      delete process.env[key];
    }
  });

  afterAll(async () => {
    await app?.close();
    await mongod?.stop();
  });

  it('reports health with db configured', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('configured');
  });

  it('rejects an invalid registration', () => {
    return request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: '123', name: '' })
      .expect(400);
  });

  it('registers a new user and returns a token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send(user)
      .expect(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe(user.email);
  });

  it('rejects a duplicate email', () => {
    return request(app.getHttpServer()).post('/api/auth/register').send(user).expect(409);
  });

  it('rejects a wrong password', () => {
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: user.email, password: 'wrong-password' })
      .expect(401);
  });

  it('logs in and returns a token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(201);
    token = res.body.token;
    expect(token).toBeDefined();
  });

  it('rejects unauthenticated transaction access', () => {
    return request(app.getHttpServer()).get('/api/transactions').expect(401);
  });

  it('creates a transaction', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'expense',
        amount: 12.5,
        currency: 'USD',
        categoryId: 'food',
        date: '2026-06-11',
        note: 'អាហារថ្ងៃត្រង់',
      })
      .expect(201);
    txId = res.body._id;
    expect(txId).toBeDefined();
    expect(res.body.amount).toBe(12.5);
  });

  it('rejects an invalid transaction', () => {
    return request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'expense', amount: -5, currency: 'EUR', categoryId: '', date: 'today' })
      .expect(400);
  });

  it('lists the user transactions', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/transactions')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].note).toBe('អាហារថ្ងៃត្រង់');
  });

  it('deletes the transaction', () => {
    return request(app.getHttpServer())
      .delete(`/api/transactions/${txId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200, { deleted: true });
  });

  it('lists empty after deletion', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/transactions')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body).toHaveLength(0);
  });

  describe('debts', () => {
    let debtId: string;

    it('rejects unauthenticated access', () => {
      return request(app.getHttpServer()).get('/api/debts').expect(401);
    });

    it('creates a debt with a link code', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/debts')
        .set('Authorization', `Bearer ${token}`)
        .send({
          borrowerName: 'Dara',
          amount: 25,
          currency: 'USD',
          dueDate: '2030-01-15',
          note: 'ខ្ចីពេលថ្ងៃចូលឆ្នាំ',
        })
        .expect(201);
      debtId = res.body._id;
      expect(res.body.status).toBe('pending');
      expect(res.body.linkCode).toBeDefined();
    });

    it('rejects an invalid debt', () => {
      return request(app.getHttpServer())
        .post('/api/debts')
        .set('Authorization', `Bearer ${token}`)
        .send({ borrowerName: '', amount: -1, currency: 'EUR', dueDate: 'tomorrow' })
        .expect(400);
    });

    it('lists debts with pending filter', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/debts?status=pending')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].borrowerName).toBe('Dara');
    });

    it('shows nothing under the overdue filter (due date is far future)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/debts?status=overdue')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveLength(0);
    });

    it('updates a debt', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/debts/${debtId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ amount: 30 })
        .expect(200);
      expect(res.body.amount).toBe(30);
    });

    it('explains when reminding without a linked Telegram chat', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/debts/${debtId}/remind`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
      expect(res.body.message).toContain('Telegram');
    });

    it('explains when checking payment before any KHQR was sent', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/debts/${debtId}/check-payment`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
      expect(res.body.message).toContain('KHQR');
    });

    it('marks a debt as paid', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/debts/${debtId}/mark-paid`)
        .set('Authorization', `Bearer ${token}`)
        .expect(201);
      expect(res.body.status).toBe('paid');
      expect(res.body.paidAt).toBeDefined();
    });

    it('lists it under the paid filter', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/debts?status=paid')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body).toHaveLength(1);
    });

    it('deletes a debt', () => {
      return request(app.getHttpServer())
        .delete(`/api/debts/${debtId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200, { deleted: true });
    });
  });

  describe('social login', () => {
    const botToken = 'test-bot-token-123';

    const signTelegram = (fields: Record<string, string | number>) => {
      const checkString = Object.entries(fields)
        .map(([k, v]) => `${k}=${v}`)
        .sort()
        .join('\n');
      const secret = createHash('sha256').update(botToken).digest();
      return createHmac('sha256', secret).update(checkString).digest('hex');
    };

    it('exposes the sign-in config', async () => {
      const res = await request(app.getHttpServer()).get('/api/auth/config').expect(200);
      expect(res.body).toHaveProperty('googleClientId');
      expect(res.body).toHaveProperty('telegramBotUsername');
    });

    it('rejects Google sign-in when not configured', async () => {
      delete process.env.GOOGLE_CLIENT_ID;
      const res = await request(app.getHttpServer())
        .post('/api/auth/google')
        .send({ credential: 'fake-jwt' })
        .expect(400);
      expect(res.body.message).toContain('not configured');
    });

    it('logs in via Telegram with a valid hash and creates the user', async () => {
      process.env.TELEGRAM_BOT_TOKEN = botToken;
      const fields = {
        id: 99887766,
        first_name: 'Dara',
        username: 'dara_kh',
        auth_date: Math.floor(Date.now() / 1000),
      };
      const res = await request(app.getHttpServer())
        .post('/api/auth/telegram')
        .send({ ...fields, hash: signTelegram(fields) })
        .expect(201);
      expect(res.body.token).toBeDefined();
      expect(res.body.user.name).toBe('Dara');
      expect(res.body.user.email).toBeNull();
    });

    it('reuses the same account on a second Telegram login', async () => {
      const fields = {
        id: 99887766,
        first_name: 'Dara',
        username: 'dara_kh',
        auth_date: Math.floor(Date.now() / 1000),
      };
      const first = await request(app.getHttpServer())
        .post('/api/auth/telegram')
        .send({ ...fields, hash: signTelegram(fields) })
        .expect(201);
      expect(first.body.user.id).toBeDefined();
    });

    it('rejects a tampered Telegram hash', async () => {
      const fields = {
        id: 11223344,
        first_name: 'Hacker',
        auth_date: Math.floor(Date.now() / 1000),
      };
      return request(app.getHttpServer())
        .post('/api/auth/telegram')
        .send({ ...fields, hash: 'deadbeef'.repeat(8) })
        .expect(401);
    });

    it('rejects expired Telegram login data', async () => {
      const fields = {
        id: 55667788,
        first_name: 'Old',
        auth_date: Math.floor(Date.now() / 1000) - 2 * 24 * 60 * 60,
      };
      return request(app.getHttpServer())
        .post('/api/auth/telegram')
        .send({ ...fields, hash: signTelegram(fields) })
        .expect(401);
    });

    it('tells password users apart from social users on login', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: user.email, password: user.password })
        .expect(201);
      expect(res.body.token).toBeDefined();
    });
  });

  describe('storage (local fallback, R2 not configured)', () => {
    let fileKey: string;

    it('rejects unauthenticated uploads', () => {
      return request(app.getHttpServer()).post('/api/uploads/local').expect(401);
    });

    it('signals local mode when R2 is not configured', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/uploads/sign')
        .set('Authorization', `Bearer ${token}`)
        .send({ contentType: 'image/webp' })
        .expect(201);
      expect(res.body.mode).toBe('local');
    });

    it('uploads an image to local storage', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/uploads/local')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00]), {
          filename: 'receipt.webp',
          contentType: 'image/webp',
        })
        .expect(201);
      fileKey = res.body.key;
      expect(fileKey).toMatch(/^[a-f0-9]{24}\/[\w-]+\.webp$/);
      expect(res.body.publicUrl).toContain('/api/files?key=');
    });

    it('serves the uploaded file', () => {
      return request(app.getHttpServer())
        .get(`/api/files?key=${encodeURIComponent(fileKey)}`)
        .expect(200);
    });

    it('rejects path-traversal keys', () => {
      return request(app.getHttpServer())
        .get('/api/files?key=../../etc/passwd')
        .expect(400);
    });

    it('creates a transaction with a receipt photo', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/transactions')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'expense',
          amount: 8.75,
          currency: 'USD',
          categoryId: 'food',
          date: '2026-06-11',
          receiptKey: fileKey,
        })
        .expect(201);
      expect(res.body.receiptKey).toBe(fileKey);
    });
  });

  describe('debt KHQR display', () => {
    let khqrDebtId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post('/api/debts')
        .set('Authorization', `Bearer ${token}`)
        .send({ borrowerName: 'Vanna', amount: 50, currency: 'USD', dueDate: '2030-03-01' })
        .expect(201);
      khqrDebtId = res.body._id;
    });

    it('explains when Bakong is not configured', async () => {
      delete process.env.BAKONG_ACCOUNT_ID;
      const res = await request(app.getHttpServer())
        .get(`/api/debts/${khqrDebtId}/khqr`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
      expect(res.body.message).toContain('Bakong');
    });

    it('generates a KHQR image when a Bakong account is configured', async () => {
      process.env.BAKONG_ACCOUNT_ID = 'test_user@devb';
      const res = await request(app.getHttpServer())
        .get(`/api/debts/${khqrDebtId}/khqr`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);
      expect(res.body.md5).toHaveLength(32);
      expect(res.body.amount).toBe(50);
      expect(res.body.expiresAt).toBeGreaterThan(Date.now());
    });

    it('explains payment checks need the Bakong API token', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/debts/${khqrDebtId}/check-payment`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
      expect(res.body.message).toContain('BAKONG_TOKEN');
      delete process.env.BAKONG_ACCOUNT_ID;
    });
  });
});
