import { BadRequestException, Injectable, Logger } from '@nestjs/common';

interface TelegramUpdate {
  update_id: number;
  message?: {
    text?: string;
    chat?: { id: number };
  };
}

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);
  private offset = 0;

  get configured(): boolean {
    return !!process.env.TELEGRAM_BOT_TOKEN;
  }

  get botUsername(): string | undefined {
    return process.env.TELEGRAM_BOT_USERNAME;
  }

  private api(method: string): string {
    return `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;
  }

  private ensureConfigured(): void {
    if (!this.configured) {
      throw new BadRequestException(
        'Telegram bot is not configured (set TELEGRAM_BOT_TOKEN in .env)',
      );
    }
  }

  async sendMessage(chatId: string, text: string): Promise<void> {
    this.ensureConfigured();
    const res = await fetch(this.api('sendMessage'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    const body = (await res.json()) as { ok: boolean; description?: string };
    if (!body.ok) {
      throw new BadRequestException(`Telegram sendMessage failed: ${body.description}`);
    }
  }

  async sendPhoto(chatId: string, png: Buffer, caption: string): Promise<void> {
    this.ensureConfigured();
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', caption);
    form.append('photo', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'khqr.png');
    const res = await fetch(this.api('sendPhoto'), { method: 'POST', body: form });
    const body = (await res.json()) as { ok: boolean; description?: string };
    if (!body.ok) {
      throw new BadRequestException(`Telegram sendPhoto failed: ${body.description}`);
    }
  }

  /** Polls new bot updates (used to link borrowers via /start deep links). */
  async getUpdates(): Promise<TelegramUpdate[]> {
    if (!this.configured) return [];
    try {
      const res = await fetch(this.api('getUpdates') + `?offset=${this.offset}&timeout=0`);
      const body = (await res.json()) as { ok: boolean; result?: TelegramUpdate[] };
      if (!body.ok || !body.result) return [];
      for (const update of body.result) {
        this.offset = Math.max(this.offset, update.update_id + 1);
      }
      return body.result;
    } catch (err) {
      this.logger.warn(`getUpdates failed: ${String(err)}`);
      return [];
    }
  }
}
