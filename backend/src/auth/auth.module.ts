import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { User, UserSchema } from './schemas/user.schema.js';
import { SignInEvent, SignInEventSchema } from './schemas/sign-in-event.schema.js';
import { JwtStrategy } from './jwt.strategy.js';
import type { SignOptions } from 'jsonwebtoken';
import { AuthRateLimit, AuthRateLimitSchema } from './auth-rate-limit.schema.js';
import { RecoveryToken, RecoveryTokenSchema } from './recovery-token.schema.js';
import { PasswordRecoveryService } from './password-recovery.service.js';
import { EmailDeliveryProvider } from '../providers/email-delivery.provider.js';
import { AuthSession, AuthSessionSchema } from './session.schema.js';
import { SessionService } from './session.service.js';
import { APP_GUARD } from '@nestjs/core';
import { AuthThrottleGuard } from './auth-throttle.guard.js';
import { EmailVerificationService } from './email-verification.service.js';
import { GoogleIdentityService } from './google-identity.service.js';
import { GoogleAuthService } from './google-auth.service.js';
import { EarlyAccessController, EarlyAccessService } from './early-access.service.js';
import { Profile, ProfileSchema } from '../profile/schemas/profile.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }, { name: Profile.name, schema: ProfileSchema }, { name: AuthRateLimit.name, schema: AuthRateLimitSchema }, { name: RecoveryToken.name, schema: RecoveryTokenSchema }, { name: SignInEvent.name, schema: SignInEventSchema }]),
    MongooseModule.forFeature([{ name: AuthSession.name, schema: AuthSessionSchema }]),
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: (configService.get<string>('JWT_EXPIRES_IN') || '7d') as SignOptions['expiresIn'],
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController, EarlyAccessController],
  providers: [EarlyAccessService, GoogleIdentityService, GoogleAuthService, AuthService, JwtStrategy, PasswordRecoveryService, EmailDeliveryProvider, EmailVerificationService, SessionService, { provide: APP_GUARD, useClass: AuthThrottleGuard }],
  exports: [AuthService, PasswordRecoveryService, EarlyAccessService],
})
export class AuthModule {}
