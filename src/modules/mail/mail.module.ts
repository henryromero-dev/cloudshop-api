import { Module } from '@nestjs/common';
import { Mailer } from './domain/mailer.js';
import { BrevoMailer } from './infrastructure/brevo-mailer.js';

@Module({
  providers: [{ provide: Mailer, useClass: BrevoMailer }],
  exports: [Mailer],
})
export class MailModule {}
