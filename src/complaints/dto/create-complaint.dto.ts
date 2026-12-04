import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateComplaintDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  customer_name: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  customer_contact?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  message: string;

  @IsString()
  @IsIn(['WHATSAPP', 'EMAIL', 'PHONE'])
  source_channel: string;
}
