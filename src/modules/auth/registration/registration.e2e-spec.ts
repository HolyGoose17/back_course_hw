import { randomUUID } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import {
  initializeTransactionalContext,
  StorageDriver,
} from 'typeorm-transactional';
import { AppModule } from '@/core/app/app.module';
import { ConfigService } from '@/core/config/config.service';
import { RegistrationAttempt } from './registration-attempt.entity';
import { User } from '@/modules/users/user.entity';

const mockSendMail = jest.fn<Promise<void>, [{ text: string }]>();
jest.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail: mockSendMail }),
}));

describe('Registration (Fastify + PostgreSQL)', () => {
  const admin = new DataSource({
    type: 'postgres',
    host: process.env.POSTGRES_HOST,
    port: Number(process.env.POSTGRES_PORT),
    username: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    database: 'postgres',
  });
  const database = process.env.POSTGRES_DB!;
  const password = ' пароль7 ';
  let app: NestFastifyApplication;
  let config: ConfigService;
  let db: DataSource;
  let created = false;
  let ip = 0;
  let email: string;

  beforeAll(async () => {
    initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
    await admin.initialize();
    const runner = admin.createQueryRunner();
    await runner.createDatabase(database);
    created = true;
    await runner.release();
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    config = app.get(ConfigService);
    db = app.get(DataSource);
  }, 30000);

  afterAll(async () => {
    await app?.close();
    if (created) {
      const runner = admin.createQueryRunner();
      await runner.dropDatabase(database);
      await runner.release();
    }
    if (admin.isInitialized) await admin.destroy();
  }, 15000);

  beforeEach(() => {
    ip++;
    email = `guest${ip}@example.org`;
    mockSendMail.mockReset().mockResolvedValue(undefined);
    config.set('REGISTRATION_CONFIRMATION_ENABLED', true);
    config.set('REGISTRATION_CONFIRMATION_METHOD', 'otp');
  });

  function post(path: string, payload: Record<string, unknown>) {
    return app.inject({
      method: 'POST',
      url: `/auth/register${path}`,
      remoteAddress: `192.0.2.${ip}`,
      payload,
    });
  }

  const register = () => post('', { email, password });
  const resend = () => post('/resend', { email: ` ${email.toUpperCase()} ` });
  const confirm = (attemptId: string, code: string) =>
    post('/confirm', { attemptId, code });
  const lastMessage = () => mockSendMail.mock.calls.at(-1)![0].text;
  const otp = () => lastMessage().match(/\b\d{6}\b/)![0];
  const token = () => lastMessage().match(/#token=([\w-]{43})/)![1];
  const age = (id: string, seconds: number) =>
    db
      .getRepository(RegistrationAttempt)
      .update(id, { issuedAt: new Date(Date.now() - seconds * 1000) });

  async function pending(method = 'otp') {
    config.set('REGISTRATION_CONFIRMATION_METHOD', method);
    const res = await register();
    expect(res.statusCode).toBe(202);
    const { attemptId } = res.json<{ attemptId: string }>();
    expect(attemptId).toEqual(expect.any(String));
    expect(res.json()).toEqual({
      confirmationRequired: true,
      method,
      attemptId,
      expiresInSeconds: 600,
      resendAfterSeconds: 60,
    });
    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: { address: email, name: '' },
      }),
    );
    return attemptId;
  }

  it('creates an active account, normalizes email and preserves +tags', async () => {
    config.set('REGISTRATION_CONFIRMATION_ENABLED', false);
    const res = await post('', {
      email: `  ${email.toUpperCase()}  `,
      password,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      id: (await db.getRepository(User).findOneByOrFail({ email })).id,
      email,
      status: 'active',
    });
    expect((await register()).statusCode).toBe(409);
    expect(
      (await post('', { email: email.replace('@', '+tag@'), password }))
        .statusCode,
    ).toBe(201);
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it('validates input and applies the IP limit before expensive hashing', async () => {
    for (const payload of [
      { email: 'invalid', password },
      { email, password: 'a123456' },
      { email, password: '12345678' },
      { email, password: 'abcdefgh' },
      { email, password: 'a'.repeat(128) + '1' },
    ]) {
      expect((await post('', payload)).statusCode).toBe(400);
    }
    expect((await register()).statusCode).toBe(429);
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it('serializes duplicate registrations, including pending accounts', async () => {
    const results = await Promise.all([register(), register()]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([202, 409]);
    expect(mockSendMail).toHaveBeenCalledTimes(1);
  });

  it('allows a correct fifth entry after disabling confirmation; consumes it once', async () => {
    const id = await pending();
    const code = otp();
    config.set('REGISTRATION_CONFIRMATION_ENABLED', false);
    const wrong = code === '000000' ? '000001' : '000000';
    for (let n = 0; n < 4; n++)
      expect((await confirm(id, wrong)).statusCode).toBe(400);
    const result = await confirm(id, code);
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({
      id: (await db.getRepository(User).findOneByOrFail({ email })).id,
      email,
      status: 'active',
    });
    expect((await confirm(id, code)).statusCode).toBe(400);
    expect((await resend()).statusCode).toBe(400);
  });

  it('counts concurrent failures, then replaces the OTP and resets the limit', async () => {
    const id = await pending();
    const old = otp();
    const wrong = old === '000000' ? '000001' : '000000';
    const failures = await Promise.all(
      Array.from({ length: 5 }, () => confirm(id, wrong)),
    );
    expect(failures.map((r) => r.statusCode)).toEqual([
      400, 400, 400, 400, 400,
    ]);
    expect((await confirm(id, old)).statusCode).toBe(429);
    expect((await resend()).statusCode).toBe(429);
    await age(id, 61);
    config.set('REGISTRATION_CONFIRMATION_ENABLED', false);
    config.set('REGISTRATION_CONFIRMATION_METHOD', 'magic_link');
    const responses = await Promise.all([resend(), resend()]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([202, 429]);
    expect(otp()).not.toBe(old);
    expect((await confirm(id, old)).statusCode).toBe(400);
    expect((await confirm(id, otp())).statusCode).toBe(200);
  });

  it('does not count expired or malformed entries', async () => {
    const id = await pending();
    expect((await confirm(randomUUID(), otp())).statusCode).toBe(400);
    expect((await confirm(id, '123')).statusCode).toBe(400);
    expect(
      (
        await post('/confirm', {
          attemptId: id,
          code: otp(),
          token: 'a'.repeat(43),
        })
      ).statusCode,
    ).toBe(400);
    await age(id, 601);
    expect((await confirm(id, otp())).statusCode).toBe(400);
    const attempt = await db
      .getRepository(RegistrationAttempt)
      .findOneByOrFail({ id });
    expect(attempt.failedEntries).toBe(0);
    expect((await resend()).statusCode).toBe(202);
    expect((await confirm(id, otp())).statusCode).toBe(200);
  });

  it('replaces the link and activates only on one POST', async () => {
    const id = await pending('magic_link');
    const previous = token();
    expect(Buffer.from(previous, 'base64url')).toHaveLength(32);
    expect(
      (await app.inject({ method: 'GET', url: '/auth/register/confirm' }))
        .statusCode,
    ).toBe(404);
    await age(id, 61);
    expect((await resend()).statusCode).toBe(202);
    expect((await post('/confirm', { token: previous })).statusCode).toBe(400);
    const results = await Promise.all([
      post('/confirm', { token: token() }),
      post('/confirm', { token: token() }),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400]);
  });

  it('rejects expired links without activating the user', async () => {
    const id = await pending('magic_link');
    await age(id, 601);
    expect((await post('/confirm', { token: token() })).statusCode).toBe(400);
    expect(await db.getRepository(User).findOneBy({ email })).toMatchObject({
      status: 'pending',
    });
  });

  it('keeps the attempt on SMTP failure and allows another delivery after cooldown', async () => {
    mockSendMail.mockRejectedValueOnce(new Error('SMTP unavailable'));
    expect((await register()).statusCode).toBe(503);
    expect((await register()).statusCode).toBe(409);
    const attempt = await db
      .getRepository(RegistrationAttempt)
      .findOneByOrFail({ user: { email } });
    expect((await resend()).statusCode).toBe(429);
    await age(attempt.id, 61);
    expect((await resend()).statusCode).toBe(202);
    expect((await confirm(attempt.id, otp())).statusCode).toBe(200);
  });
});
