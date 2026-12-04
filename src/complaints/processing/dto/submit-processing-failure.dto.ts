import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

export class SubmitProcessingFailureDto {
  @IsUUID()
  complaint_id: string;

  @IsUUID()
  claim_token: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  error_message: string;
}
