import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class SubmitApprovalDecisionDto {
  @IsUUID()
  complaint_id: string;

  @IsString()
  @IsIn(['APPROVED', 'REJECTED'])
  decision: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  reviewer: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comments?: string;
}
