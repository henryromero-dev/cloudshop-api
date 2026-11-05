import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ProfileService } from './application/profile.service.js';
import { ProfileRepository } from './domain/profile.js';
import { DrizzleProfileRepository } from './infrastructure/drizzle-profile.repository.js';
import { ProfileController } from './presentation/profile.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [ProfileController],
  providers: [ProfileService, { provide: ProfileRepository, useClass: DrizzleProfileRepository }],
})
export class ProfileModule {}
