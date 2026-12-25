import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../../../common/presentation/page-query.dto.js';
import { PROMO_CODE_PATTERN, PromoDiscountType } from '../domain/promo-math.js';
import { PayoutMethod, RedemptionStatus } from '../domain/promotion.js';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const upperTrimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const nullableTrimString = ({ value }: { value: unknown }) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
};

export class SavePromoterDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  public name!: string;

  @Transform(trimString)
  @IsEmail()
  @MaxLength(254)
  public email!: string;

  @IsOptional()
  @Transform(nullableTrimString)
  @IsString()
  @MaxLength(254)
  public userLogin?: string | null;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  public defaultCommissionRate!: number;

  @IsOptional()
  @IsEnum(PayoutMethod)
  public payoutMethod?: PayoutMethod | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  public payoutDetails?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  public notes?: string;

  @IsBoolean()
  public active!: boolean;
}

export class SavePromoCodeDto {
  @Transform(upperTrimString)
  @IsString()
  @Matches(PROMO_CODE_PATTERN, {
    message: 'code must be 3 to 32 ASCII letters, digits, hyphens or underscores',
  })
  public code!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  public description?: string;

  @IsOptional()
  @Transform(nullableTrimString)
  @IsUUID()
  public promoterId?: string | null;

  @IsEnum(PromoDiscountType)
  public discountType!: PromoDiscountType;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100_000)
  public discountValue!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100_000)
  public maxDiscount?: number | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100_000)
  public minOrderAmount?: number | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  public commissionRate?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  public maxUses?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10_000)
  public maxUsesPerCustomer?: number | null;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  public startsAt?: Date | null;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  public expiresAt?: Date | null;

  @IsBoolean()
  public active!: boolean;
}

export class PromoCodesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  public promoterId?: string;
}

export class RedemptionsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  public promoterId?: string;

  @IsOptional()
  @IsUUID()
  public promoCodeId?: string;

  @IsOptional()
  @IsEnum(RedemptionStatus)
  public status?: RedemptionStatus;
}

export class MyRedemptionsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(RedemptionStatus)
  public status?: RedemptionStatus;
}

export class CancelRedemptionDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(240)
  public reason?: string;
}

export class PayoutsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  public promoterId?: string;
}

export class CreatePayoutDto {
  @IsUUID()
  public promoterId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID(undefined, { each: true })
  public redemptionIds?: string[];

  @IsEnum(PayoutMethod)
  public method!: PayoutMethod;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  public reference?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  public notes?: string;
}
