import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import type { Env } from '../../config/env.js';
import { MediaService } from './application/media.service.js';
import { FileStorage } from './domain/file-storage.js';
import { ImageProcessor } from './domain/image-processor.js';
import { MediaUsage } from './domain/media-usage.js';
import { DrizzleMediaUsage } from './infrastructure/drizzle-media-usage.repository.js';
import { LocalDiskFileStorage } from './infrastructure/local-disk-file-storage.js';
import { SharpImageProcessor } from './infrastructure/sharp-image-processor.js';
import { AdminMediaController, MediaController } from './presentation/media.controller.js';

const BYTES_PER_MB = 1024 * 1024;

@Module({
  imports: [
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        limits: { fileSize: config.get('MAX_UPLOAD_MB', { infer: true }) * BYTES_PER_MB, files: 1 },
      }),
    }),
  ],
  controllers: [MediaController, AdminMediaController],
  providers: [
    MediaService,
    {
      provide: FileStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new LocalDiskFileStorage(resolve(process.cwd(), config.get('STORAGE_DIR', { infer: true }))),
    },
    { provide: ImageProcessor, useClass: SharpImageProcessor },
    { provide: MediaUsage, useClass: DrizzleMediaUsage },
  ],
  exports: [MediaService, FileStorage, ImageProcessor, MulterModule],
})
export class MediaModule {}
