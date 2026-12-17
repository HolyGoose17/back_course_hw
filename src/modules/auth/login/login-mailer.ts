import { Injectable, Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { ConfigService } from '@/core/config/config.service';
import type { ConfirmationMethod } from '../auth.constants';
import { MailUndeliveredException } from '../auth.exceptions';

@Injectable()
export class LoginMailer {
  private readonly logger = new Logger(LoginMailer.name);

  constructor(private readonly config: ConfigService) {}

  async send(email: string, method: ConfirmationMethod, secret: string) {
    try {
      const transport = createTransport(
        this.config.getOrThrow<string>('SMTP_URL'),
      );
      const text =
        method === 'otp'
          ? `Код подтверждения входа: ${secret}`
          : `Подтвердите вход по ссылке: ${this.link(secret)}`;
      await transport.sendMail({
        from: this.config.getOrThrow<string>('SMTP_FROM'),
        to: { address: email, name: '' },
        subject: 'Подтверждение входа',
        text: `${text}\nСрок действия — 10 минут.`,
      });
      this.logger.log({ event: 'login.email.sent', method });
    } catch {
      this.logger.warn({ event: 'login.email.failed', method });
      throw new MailUndeliveredException();
    }
  }

  private link(token: string): string {
    const url = new URL(this.config.getOrThrow<string>('LOGIN_LINK_URL'));
    url.hash = new URLSearchParams({ token }).toString();
    return url.toString();
  }
}
