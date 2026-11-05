import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../../common/auth/decorators.js';
import { ReferenceDataRepository } from '../domain/reference-data.js';

@ApiTags('reference-data')
@Public()
@Controller('reference-data')
export class ReferenceDataController {
  constructor(private readonly repository: ReferenceDataRepository) {}

  @Get('colors')
  public colors() {
    return this.repository.listColors();
  }

  @Get('sizes')
  public sizes() {
    return this.repository.listSizes();
  }

  @Get('genders')
  public genders() {
    return this.repository.listGenders();
  }
}
