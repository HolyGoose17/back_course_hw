import {
  Controller,
  Get,
  HttpCode,
  Module,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import fastifyCookie from '@fastify/cookie';
import { DataSource } from 'typeorm';
import {
  initializeTransactionalContext,
  StorageDriver,
} from 'typeorm-transactional';
import { AppModule } from '@/core/app/app.module';
import { ConfigService } from '@/core/config/config.service';
import { AuthModule } from '@/modules/auth/auth.module';
import { UsersModule } from '@/modules/users/users.module';
import { User, UserStatus } from '@/modules/users/user.entity';
import { AccessGuard } from './access.guard';
import { LoginAttempt } from './login-attempt.entity';

const mockSendMail = jest.fn<Promise<void>, [{ text: string }]>();
jest.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail: mockSendMail }),
}));

@Controller('probe')
class ProbeController {
  @Get()
  @UseGuards(AccessGuard)
  @HttpCode(204)
  ping() {}
}

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [ProbeController],
})
class ProbeModule {}

describe('Authentication (Fastify + PostgreSQL)', () => {
  const database = process.env.POSTGRES_DB!;
  const admin = new DataSource({
    type: 'postgres',
    host: process.env.POSTGRES_HOST,
    port: Number(process.env.POSTGRES_PORT),
    username: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    database: 'postgres',
  });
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
      imports: [AppModule, ProbeModule],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.register(fastifyCookie);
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
    email = `user${ip}@example.org`;
    mockSendMail.mockReset().mockResolvedValue(undefined);
    config.set('LOGIN_EMAIL_CONFIRMATION_ENABLED', false);
    config.set('LOGIN_EMAIL_CONFIRMATION_METHOD', 'otp');
    config.set('REGISTRATION_CONFIRMATION_ENABLED', false);
  });

  function post(
    url: string,
    payload?: Record<string, unknown>,
    headers: Record<string, string> = {},
  ) {
    return app.inject({
      method: 'POST',
      url,
      remoteAddress: `203.0.113.${ip}`,
      payload,
      headers,
    });
  }

  async function register(status: UserStatus = UserStatus.Active) {
    const res = await post('/auth/register', { email, password });
    expect(res.statusCode).toBe(201);
    if (status !== UserStatus.Active) {
      await db.getRepository(User).update({ email }, { status });
    }
  }

  function cookie(res: { headers: Record<string, unknown> }, name: string) {
    const raw = res.headers['set-cookie'];
    const list = Array.isArray(raw)
      ? raw.map((item) => (typeof item === 'string' ? item : ''))
      : typeof raw === 'string'
        ? [raw]
        : [];
    return list.find((item) => item.startsWith(`${name}=`)) ?? '';
  }

  function cookieValue(line: string) {
    return line.split(';')[0].split('=').slice(1).join('=');
  }

  const lastMessage = (): string => {
    const payload = mockSendMail.mock.calls.at(-1)?.[0];
    if (!payload) throw new Error('No mail was sent');
    return payload.text;
  };
  const otp = () => lastMessage().match(/\b\d{6}\b/)![0];
  const magic = () => lastMessage().match(/#token=([^&\s]+)/)![1];

  it('issues host-only cookies on a direct login and refreshes them', async () => {
    await register();
    const login = await post('/auth/login', { email, password });
    expect(login.statusCode).toBe(204);
    expect(login.body).toBe('');
    const access = cookie(login, 'access_token');
    const refresh = cookie(login, 'refresh_token');
    expect(access).toContain('HttpOnly');
    expect(access).toContain('Secure');
    expect(access).toContain('SameSite=Strict');
    expect(access).toContain('Max-Age=900');
    expect(access).not.toContain('Domain=');
    expect(refresh).toContain('Path=/auth/refresh');
    expect(refresh).toContain('Max-Age=2592000');
    const next = await post('/auth/refresh', undefined, {
      cookie: `refresh_token=${cookieValue(refresh)}`,
    });
    expect(next.statusCode).toBe(204);
    expect(cookie(next, 'access_token')).toContain('access_token=');
    const probe = await app.inject({
      method: 'GET',
      url: '/probe',
      headers: { cookie: `access_token=${cookieValue(access)}` },
    });
    expect(probe.statusCode).toBe(204);
  });

  it('returns the same 401 for unknown, wrong password and inactive users', async () => {
    await register();
    const unknown = await post('/auth/login', {
      email: `missing${ip}@example.org`,
      password,
    });
    const wrong = await post('/auth/login', { email, password: 'wrong-pass1' });
    await db
      .getRepository(User)
      .update({ email }, { status: UserStatus.Pending });
    const pending = await post('/auth/login', { email, password });
    for (const res of [unknown, wrong, pending]) {
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({
        statusCode: 401,
        code: 'invalid_credentials',
      });
    }
  });

  it.each([UserStatus.Blocked, UserStatus.Deleting, UserStatus.Deleted])(
    'rejects %s users on login and refresh',
    async (status) => {
      await register();
      const login = await post('/auth/login', { email, password });
      const refresh = cookieValue(cookie(login, 'refresh_token'));
      await db.getRepository(User).update({ email }, { status });
      expect((await post('/auth/login', { email, password })).statusCode).toBe(
        401,
      );
      expect(
        (
          await post('/auth/refresh', undefined, {
            cookie: `refresh_token=${refresh}`,
          })
        ).statusCode,
      ).toBe(401);
    },
  );

  it('completes OTP login, counts a successful fifth entry and then 429', async () => {
    config.set('LOGIN_EMAIL_CONFIRMATION_ENABLED', true);
    await register();
    const challenge = await post('/auth/login', { email, password });
    expect(challenge.statusCode).toBe(202);
    const { attemptId } = challenge.json<{ attemptId: string }>();
    expect(challenge.json()).toEqual({
      confirmationRequired: true,
      method: 'otp',
      attemptId,
      expiresInSeconds: 600,
      resendAfterSeconds: 60,
    });
    const code = otp();
    const wrong = code === '000000' ? '000001' : '000000';
    for (let n = 0; n < 4; n++) {
      expect(
        (await post('/auth/login/confirm', { attemptId, code: wrong }))
          .statusCode,
      ).toBe(400);
    }
    const ok = await post('/auth/login/confirm', { attemptId, code });
    expect(ok.statusCode).toBe(204);
    expect(cookie(ok, 'access_token')).toContain('access_token=');
    expect(
      (await post('/auth/login/confirm', { attemptId, code })).statusCode,
    ).toBe(400);
  });

  it('exhausts OTP, keeps the method on resend and starts over via login', async () => {
    config.set('LOGIN_EMAIL_CONFIRMATION_ENABLED', true);
    await register();
    const first = await post('/auth/login', { email, password });
    const { attemptId } = first.json<{ attemptId: string }>();
    const old = otp();
    await db
      .getRepository(LoginAttempt)
      .update(attemptId, { lastSentAt: new Date(Date.now() - 61_000) });
    config.set('LOGIN_EMAIL_CONFIRMATION_METHOD', 'magic_link');
    const resent = await post('/auth/login/resend', { attemptId });
    expect(resent.statusCode).toBe(202);
    expect(resent.json()).toMatchObject({ method: 'otp', attemptId });
    expect(otp()).not.toBe(old);
    const code = otp();
    const wrong = code === '000000' ? '000001' : '000000';
    for (let n = 0; n < 5; n++) {
      expect(
        (await post('/auth/login/confirm', { attemptId, code: wrong }))
          .statusCode,
      ).toBe(400);
    }
    expect(
      (await post('/auth/login/confirm', { attemptId, code })).statusCode,
    ).toBe(429);
    expect((await post('/auth/login/resend', { attemptId })).statusCode).toBe(
      429,
    );
    const next = await post('/auth/login', { email, password });
    expect(next.statusCode).toBe(202);
    expect(next.json()).toMatchObject({ method: 'magic_link' });
    expect(
      (await post('/auth/login/confirm', { token: magic() })).statusCode,
    ).toBe(204);
  });

  it('activates a magic-link login only on POST with the current token', async () => {
    config.set('LOGIN_EMAIL_CONFIRMATION_ENABLED', true);
    config.set('LOGIN_EMAIL_CONFIRMATION_METHOD', 'magic_link');
    await register();
    const challenge = await post('/auth/login', { email, password });
    const { attemptId } = challenge.json<{ attemptId: string }>();
    const previous = magic();
    expect(previous.startsWith(`${attemptId}.`)).toBe(true);
    await db
      .getRepository(LoginAttempt)
      .update(attemptId, { lastSentAt: new Date(Date.now() - 61_000) });
    expect((await post('/auth/login/resend', { attemptId })).statusCode).toBe(
      202,
    );
    expect(
      (await post('/auth/login/confirm', { token: previous })).statusCode,
    ).toBe(400);
    const current = magic();
    const results = await Promise.all([
      post('/auth/login/confirm', { token: current }),
      post('/auth/login/confirm', { token: current }),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([204, 400]);
  });

  it('clears cookies on logout and rejects CSRF from an untrusted origin', async () => {
    await register();
    const login = await post('/auth/login', { email, password });
    const out = await post('/auth/logout');
    expect(out.statusCode).toBe(204);
    expect(cookie(out, 'access_token')).toContain('Max-Age=0');
    expect(cookie(out, 'refresh_token')).toContain('Max-Age=0');
    expect(cookie(login, 'access_token').length).toBeGreaterThan(0);
    const foreign = await post(
      '/auth/login',
      { email, password },
      { origin: 'https://evil.example' },
    );
    expect(foreign.statusCode).toBe(403);
    expect(foreign.json()).toMatchObject({ code: 'csrf_rejected' });
    const trusted = await post(
      '/auth/login',
      { email, password },
      {
        origin: 'https://app.example.org',
        'x-csrf-protection': '1',
      },
    );
    expect(trusted.statusCode).toBe(204);
    expect(cookie(trusted, 'access_token')).toContain('SameSite=None');
  });

  it('keeps SMTP failure after a committed challenge', async () => {
    config.set('LOGIN_EMAIL_CONFIRMATION_ENABLED', true);
    await register();
    mockSendMail.mockRejectedValueOnce(new Error('SMTP unavailable'));
    const failed = await post('/auth/login', { email, password });
    expect(failed.statusCode).toBe(503);
    expect(failed.json()).toMatchObject({
      confirmationRequired: true,
      method: 'otp',
      retryAfterSeconds: 60,
    });
    const attemptId = failed.json<{ attemptId: string }>().attemptId;
    expect(
      await db.getRepository(LoginAttempt).findOneBy({ id: attemptId }),
    ).toBeTruthy();
  });
});
