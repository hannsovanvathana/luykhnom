import 'dotenv/config';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { DebtsModule } from './debts/debts.module';
import { TransactionsModule } from './transactions/transactions.module';

const mongoUri = process.env.MONGODB_URI;

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Without MONGODB_URI the server still boots (health only) so the
    // frontend can be developed before a database exists.
    ...(mongoUri
      ? [
          MongooseModule.forRoot(mongoUri),
          ScheduleModule.forRoot(),
          AuthModule,
          TransactionsModule,
          DebtsModule,
        ]
      : []),
  ],
  controllers: [AppController],
})
export class AppModule {}
