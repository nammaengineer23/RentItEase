import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export enum SocialReconciliationOutcome {
  PUBLISHED = 'PUBLISHED',
  NOT_PUBLISHED = 'NOT_PUBLISHED',
}

export class ReconcilePostDto {
  @IsEnum(SocialReconciliationOutcome)
  outcome!: SocialReconciliationOutcome;

  @IsString()
  @MinLength(8)
  @MaxLength(1000)
  note!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  externalId?: string;
}
