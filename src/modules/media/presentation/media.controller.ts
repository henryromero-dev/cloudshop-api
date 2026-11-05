import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import { BusinessRuleError } from '../../../common/errors/domain.errors.js';
import { MediaService } from '../application/media.service.js';

const UPLOAD_THROTTLE = { default: { limit: 60, ttl: 60_000 } };
const ONE_YEAR_SECONDS = 31_536_000;

@ApiTags('media')
@Public()
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  /**
   * Serves a stored image. File names are random UUIDs, so responses are immutable and cacheable for a year.
   * `Cross-Origin-Resource-Policy: cross-origin` lets a front end on another origin embed the picture.
   */
  @Get('images/:year/:month/:file')
  public async image(
    @Param('year') year: string,
    @Param('month') month: string,
    @Param('file') file: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const data = await this.media.readImage(`images/${year}/${month}/${file}`);
    response.set({
      'Cache-Control': `public, max-age=${ONE_YEAR_SECONDS}, immutable`,
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    return new StreamableFile(data, { type: 'image/webp', length: data.length });
  }
}

@ApiTags('admin / media')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/media')
export class AdminMediaController {
  constructor(private readonly media: MediaService) {}

  /** Multipart upload (field `file`). Returns the url to store on a category, product or variant. */
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @Throttle(UPLOAD_THROTTLE)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file'))
  @Post('images')
  public upload(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BusinessRuleError('Send the image in the "file" field', 'file_required');
    }
    return this.media.uploadImage(file.buffer);
  }
}
