import { IsBoolean } from 'class-validator';

export class SaveMaintenanceDto {
  /** True takes the storefront offline for visitors (an admin still sees it). */
  @IsBoolean()
  public enabled!: boolean;
}
