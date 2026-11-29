import { Transform, Type } from 'class-transformer';
import { IsDefined, IsEmail, IsEmpty, IsString, MaxLength, MinLength, Matches, ValidateNested } from 'class-validator';
import { CreateProfileDto } from '../../profile/dto/profile.dto.js';
import { IsStrongPassword } from '../validators/password.validator.js';
import { ApiHideProperty } from '@nestjs/swagger';

export class RegisterDto {
  @IsDefined() @ValidateNested() @Type(() => CreateProfileDto) profile: CreateProfileDto;
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsString()
  @IsStrongPassword({
    message: 'Password must contain at least one lowercase letter, one uppercase letter, one number, and be between 8-15 characters'
  })
  password: string;
  @Matches(/^[a-f0-9]{64}$/, { message: 'Your verification request is invalid or has expired. Please request a new code.' }) requestId: string;
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit verification code sent to your email.' }) code: string;
}

export class LoginDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}

export class AdminLoginDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsString() @Matches(/^admin$/)
  username: string;

  @IsString() @MinLength(1) @MaxLength(128)
  password: string;
}

export class AuthResponseDto {
  access_token: string;
  user: {
    id: string;
    email: string;
    name: string;
    emailVerified?: boolean;
    legacyEmailAccess?: boolean;
  };
}

export class SessionResponseDto extends AuthResponseDto {
  expires_in: number;
}

export class RefreshDto {
  @ApiHideProperty()
  @IsEmpty({ message: 'Refresh credentials must be supplied by cookie' })
  refresh_token?: never;
}

export class AdminLoginVerifyDto {
  @Matches(/^[a-f0-9]{64}$/, { message: 'Your sign-in code has expired. Sign in again to get a new one.' }) requestId: string;
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code sent to the administrator email.' }) code: string;
}
