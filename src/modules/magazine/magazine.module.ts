import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { MagazineService } from './application/magazine.service.js';
import { HtmlSanitizer, MagazineRepository } from './domain/magazine-page.js';
import { DrizzleMagazineRepository } from './infrastructure/drizzle-magazine.repository.js';
import { SanitizeHtmlSanitizer } from './infrastructure/sanitize-html.sanitizer.js';
import { AdminMagazineController, MagazineController } from './presentation/magazine.controller.js';

@Module({
  imports: [MediaModule],
  controllers: [MagazineController, AdminMagazineController],
  providers: [
    MagazineService,
    { provide: MagazineRepository, useClass: DrizzleMagazineRepository },
    { provide: HtmlSanitizer, useClass: SanitizeHtmlSanitizer },
  ],
})
export class MagazineModule {}
