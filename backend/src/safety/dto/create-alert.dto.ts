import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsNumber, IsOptional, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class AlertLocationDto {
  @IsNumber() @Min(-90) @Max(90) lat: number;
  @IsNumber() @Min(-180) @Max(180) lng: number;
  @IsNumber() @Min(0) @Max(10000) accuracyMeters: number;
  @IsDateString({ strict: true, strictSeparator: true }) capturedAt: string;
}

export class CreateAlertDto {
  @Matches(/^[A-Za-z0-9._:-]{12,100}$/) idempotencyKey: string;
  @IsIn(['manual', 'inactivity', 'cancelled']) eventType: 'manual' | 'inactivity' | 'cancelled';
  @IsOptional() @ValidateNested() @Type(() => AlertLocationDto) location?: AlertLocationDto;
  // A workout begun on the phone has a local id until it syncs. The alarm still counts, so the id is dropped, not refused.
  @Transform(({ value }) => typeof value === 'string' && value.startsWith('local-') ? undefined : value)
  @IsOptional() @Matches(/^[a-f\d]{24}$/i) workoutSessionId?: string;
  @IsOptional() @MaxLength(80) exerciseId?: string;
  /** How the Android app's own text to the contact went. When present, the server only records it and contacts nobody. */
  @IsOptional() @IsIn(['sent', 'failed', 'unknown']) phoneText?: 'sent' | 'failed' | 'unknown';
}
