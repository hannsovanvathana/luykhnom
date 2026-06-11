import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { createHash, createHmac } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { Model } from 'mongoose';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { TelegramAuthDto } from './dto/telegram-auth.dto';
import { User, UserDocument } from './user.schema';

const TELEGRAM_AUTH_MAX_AGE_S = 24 * 60 * 60;

@Injectable()
export class AuthService {
  private googleClient = new OAuth2Client();

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.userModel.findOne({ email: dto.email.toLowerCase() });
    if (existing) {
      throw new ConflictException('Email already registered');
    }
    const user = await this.userModel.create({
      email: dto.email,
      name: dto.name,
      passwordHash: await bcrypt.hash(dto.password, 10),
    });
    return this.toAuthResponse(user);
  }

  async login(dto: LoginDto) {
    const user = await this.userModel.findOne({ email: dto.email.toLowerCase() });
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'This account uses Google or Telegram sign-in — use those buttons instead',
      );
    }
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.toAuthResponse(user);
  }

  /** Verifies a Google Identity Services ID token, then finds/creates the user. */
  async googleLogin(credential: string) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      throw new BadRequestException('Google Sign-In is not configured (set GOOGLE_CLIENT_ID)');
    }
    let payload;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: credential,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Invalid Google credential');
    }
    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid Google credential');
    }

    let user = await this.userModel.findOne({ googleId: payload.sub });
    if (!user && payload.email) {
      // Same email already registered with a password → link the accounts.
      user = await this.userModel.findOne({ email: payload.email.toLowerCase() });
      if (user) {
        user.googleId = payload.sub;
        user.photoUrl = user.photoUrl ?? payload.picture;
        await user.save();
      }
    }
    if (!user) {
      user = await this.userModel.create({
        googleId: payload.sub,
        email: payload.email?.toLowerCase(),
        name: payload.name ?? payload.email ?? 'Google user',
        photoUrl: payload.picture,
      });
    }
    return this.toAuthResponse(user);
  }

  /** Verifies the Telegram Login Widget HMAC, then finds/creates the user. */
  async telegramLogin(dto: TelegramAuthDto) {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      throw new BadRequestException(
        'Telegram login is not configured (set TELEGRAM_BOT_TOKEN)',
      );
    }
    if (!this.verifyTelegramHash(dto, botToken)) {
      throw new UnauthorizedException('Invalid Telegram login data');
    }
    if (Date.now() / 1000 - dto.auth_date > TELEGRAM_AUTH_MAX_AGE_S) {
      throw new UnauthorizedException('Telegram login data has expired');
    }

    const telegramId = String(dto.id);
    let user = await this.userModel.findOne({ telegramId });
    if (!user) {
      user = await this.userModel.create({
        telegramId,
        name: [dto.first_name, dto.last_name].filter(Boolean).join(' '),
        photoUrl: dto.photo_url,
      });
    }
    return this.toAuthResponse(user);
  }

  private verifyTelegramHash(dto: TelegramAuthDto, botToken: string): boolean {
    const { hash, ...fields } = dto;
    const checkString = Object.entries(fields)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => `${key}=${value}`)
      .sort()
      .join('\n');
    const secret = createHash('sha256').update(botToken).digest();
    const expected = createHmac('sha256', secret).update(checkString).digest('hex');
    return expected === hash;
  }

  private toAuthResponse(user: UserDocument) {
    return {
      token: this.jwt.sign({ sub: user._id.toString(), email: user.email ?? null }),
      user: {
        id: user._id.toString(),
        email: user.email ?? null,
        name: user.name,
        photoUrl: user.photoUrl ?? null,
      },
    };
  }
}
