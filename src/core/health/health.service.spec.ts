import { Test, TestingModule } from '@nestjs/testing';
import { TerminusModule } from '@nestjs/terminus';
import { ConfigService } from '@/core/config/config.service';
import { AuthKeysHealthIndicator } from './auth-keys.health';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let service: HealthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [TerminusModule],
      providers: [
        HealthService,
        AuthKeysHealthIndicator,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'JWT_ISSUER' || key === 'JWT_AUDIENCE'
                ? 'mnt'
                : 'x'.repeat(32) + key,
          },
        },
      ],
    }).compile();

    service = module.get<HealthService>(HealthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
