import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../../common/auth/decorators.js';
import { MrwAgenciesService } from '../application/mrw-agencies.service.js';
import { ReferenceDataRepository } from '../domain/reference-data.js';

@ApiTags('reference-data')
@Public()
@Controller('reference-data')
export class ReferenceDataController {
  constructor(
    private readonly repository: ReferenceDataRepository,
    private readonly mrwAgencies: MrwAgenciesService,
  ) {}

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

  @Get('mrw-agencies')
  public agencies() {
    return this.mrwAgencies.list();
  }
}
