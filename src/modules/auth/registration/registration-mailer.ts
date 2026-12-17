import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { ConfigService } from '@/core/config/config.service';
import type { ConfirmationMethod } from '../auth.constants';

@Injectable()
export class RegistrationMailer {
  private readonly logger = new Logger(RegistrationMailer.name);

  constructor(private readonly config: ConfigService) {}

  async send(email: string, method: ConfirmationMethod, secret: string) {
    try {
      const transport = createTransport(
        this.config.getOrThrow<string>('SMTP_URL'),
      );
      const text =
        method === 'otp'
          ? `Код подтверждения регистрации: ${secret}`
          : `Подтвердите регистрацию по ссылке: ${this.link(secret)}`;
      await transport.sendMail({
        from: this.config.getOrThrow<string>('SMTP_FROM'),
        to: { address: email, name: '' },
        subject: 'Подтверждение регистрации',
        text: `${text}\nСрок действия — 10 минут.`,
      });
      this.logger.log({ event: 'registration.email.sent', method });
    } catch {
      this.logger.warn({ event: 'registration.email.failed', method });
      throw new ServiceUnavailableException('Confirmation email not sent');
    }
  }

  private link(token: string): string {
    const url = new URL(
      this.config.getOrThrow<string>('REGISTRATION_LINK_URL'),
    );
    // The frontend submits the fragment via POST. GET and access logs omit it.
    url.hash = new URLSearchParams({ token }).toString();
    return url.toString();
  }
}
