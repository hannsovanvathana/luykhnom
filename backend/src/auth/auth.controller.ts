import { Body, Controller, Get, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString } from 'class-validator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { TelegramAuthDto } from './dto/telegram-auth.dto';

class GoogleAuthDto {
  @IsString()
  credential: string;
}

@Controller('auth')
@Throttle({ default: { limit: 20, ttl: 60_000 } })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Public: tells the frontend which sign-in methods are available. */
  @Get('config')
  config() {
    return {
      googleClientId: process.env.GOOGLE_CLIENT_ID ?? null,
      telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME ?? null,
    };
  }

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('google')
  google(@Body() dto: GoogleAuthDto) {
    return this.auth.googleLogin(dto.credential);
  }

  @Post('telegram')
  telegram(@Body() dto: TelegramAuthDto) {
    return this.auth.telegramLogin(dto);
  }
}
