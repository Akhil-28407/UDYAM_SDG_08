import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { MongooseModule } from '@nestjs/mongoose';
import { mongoUri } from './env';
import { CoreModule } from './database/core.module';
import { AuthGuard } from './common/auth.guard';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { BriefsModule } from './briefs/briefs.module';
import { ApplicationsModule } from './applications/applications.module';
import { WorkItemsModule } from './work-items/work-items.module';
import { PortfolioModule } from './portfolio/portfolio.module';
import { OpportunitiesModule } from './opportunities/opportunities.module';
import { AdminModule } from './admin/admin.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({ useFactory: () => ({ uri: mongoUri(), autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 }) }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: `${Number(config.get('SESSION_DAYS') ?? 7)}d` },
      }),
    }),
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }]),
    CoreModule,
    AuthModule,
    UsersModule,
    BriefsModule,
    ApplicationsModule,
    WorkItemsModule,
    PortfolioModule,
    OpportunitiesModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
