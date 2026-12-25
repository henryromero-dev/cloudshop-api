import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { CurrentUser, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { VENEZUELA_DOCUMENT } from '../../../common/domain/venezuela.js';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { CustomersService } from '../application/customers.service.js';
import { CustomerInput } from '../domain/customer.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CustomerBodyDto implements CustomerInput {
  @IsString() @Length(1, 80) public firstName!: string;
  @IsString() @Length(1, 80) public lastName!: string;
  @IsEmail() @MaxLength(254) public email!: string;
  @IsOptional() @IsString() @MaxLength(40) public phone: string = '';
  @Transform(trim)
  @IsString()
  @Matches(VENEZUELA_DOCUMENT, { message: 'documentId must be a cédula like V12345678' })
  public documentId!: string;
  @IsOptional() @IsString() @MaxLength(300) public address: string = '';
}

@ApiTags('admin / customers')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  public list(@Query() query: PageQueryDto) {
    return this.customers.listPage(query);
  }

  /** Every customer, for pickers. */
  @Get('all')
  public all() {
    return this.customers.listAll();
  }

  @Get(':id')
  public get(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.get(id);
  }

  @Post()
  public create(@Body() body: CustomerBodyDto, @CurrentUser() user: AuthenticatedUser) {
    return this.customers.create(body, user.username);
  }

  @Put(':id')
  public update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CustomerBodyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.customers.update(id, body, user.username);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':id')
  public remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.customers.remove(id, user.username);
  }
}
