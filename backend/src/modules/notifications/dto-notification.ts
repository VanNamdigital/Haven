import { IsOptional, IsString, Length } from 'class-validator';

export class CreateNotificationDto {
  @IsString()
  userId!: string;

  @IsString()
  @Length(1, 64)
  type!: string;

  @IsString()
  @Length(1, 255)
  title!: string;

  @IsString()
  @Length(1, 2000)
  message!: string;

  @IsOptional()
  data?: Record<string, unknown>;
}