import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn } from 'class-validator';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StorageService } from './storage.service';

class SignUploadDto {
  @IsIn(['image/webp', 'image/jpeg', 'image/png'])
  contentType: string;
}

interface AuthedRequest {
  user: { sub: string };
}

@Controller()
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Post('uploads/sign')
  @UseGuards(JwtAuthGuard)
  sign(@Req() req: AuthedRequest, @Body() dto: SignUploadDto) {
    return this.storage.signUpload(req.user.sub, dto.contentType);
  }

  @Post('uploads/local')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  async uploadLocal(@Req() req: AuthedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No file provided (field name must be "file")');
    }
    const key = await this.storage.saveLocal(req.user.sub, file.mimetype, file.buffer);
    return { key, publicUrl: this.storage.publicUrl(key) };
  }

  /** Public (img tags cannot send Authorization headers); keys are unguessable UUIDs. */
  @Get('files')
  async file(@Query('key') key: string, @Res() res: Response) {
    const resolved = await this.storage.resolveFile(key ?? '');
    if (resolved.kind === 'redirect') {
      return res.redirect(resolved.url);
    }
    return res.sendFile(resolved.path);
  }
}
