import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class SubmitProcessingResultDto {
  @IsUUID()
  complaint_id: string;

  @IsUUID()
  claim_token: string;

  @IsString()
  @IsIn([
    'DELIVERY',
    'DAMAGED_PRODUCT',
    'WRONG_PRODUCT',
    'REFUND',
    'CUSTOMER_SERVICE',
    'OTHER',
  ])
  category: string;

  @IsString()
  @IsIn(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'])
  priority: string;

  @IsString()
  @IsIn(['POSITIVE', 'NEUTRAL', 'NEGATIVE'])
  sentiment: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  summary: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  recommended_action: string;

  @IsBoolean()
  escalation_required: boolean;
}
