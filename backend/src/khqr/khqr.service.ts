import { BadRequestException, Injectable } from '@nestjs/common';
import { BakongKHQR, IndividualInfo, khqrData } from 'bakong-khqr';

const QR_VALIDITY_MS = 24 * 60 * 60 * 1000;

export interface GeneratedKhqr {
  qr: string;
  md5: string;
  expiresAt: number;
}

export interface PaymentCheck {
  state: 'paid' | 'unpaid' | 'failed';
  hash?: string;
}

@Injectable()
export class KhqrService {
  get configured(): boolean {
    return !!process.env.BAKONG_ACCOUNT_ID;
  }

  get apiConfigured(): boolean {
    return !!process.env.BAKONG_TOKEN;
  }

  /** Dynamic individual KHQR for an exact amount (expires after 24h). */
  generate(amount: number, currency: 'USD' | 'KHR', billNumber?: string): GeneratedKhqr {
    if (!this.configured) {
      throw new BadRequestException('Bakong is not configured (set BAKONG_ACCOUNT_ID in .env)');
    }
    const expiresAt = Date.now() + QR_VALIDITY_MS;
    const info = new IndividualInfo(
      process.env.BAKONG_ACCOUNT_ID!,
      process.env.BAKONG_MERCHANT_NAME ?? 'LuyKhnom',
      process.env.BAKONG_MERCHANT_CITY ?? 'Phnom Penh',
      {
        currency: currency === 'USD' ? khqrData.currency.usd : khqrData.currency.khr,
        amount,
        expirationTimestamp: expiresAt,
        billNumber: billNumber?.slice(0, 25),
        purposeOfTransaction: 'Debt repayment',
      },
    );
    const res = new BakongKHQR().generateIndividual(info);
    if (res.status.code !== 0 || !res.data) {
      throw new BadRequestException(
        `KHQR generation failed: ${res.status.message ?? `error ${res.status.errorCode}`}`,
      );
    }
    return { qr: res.data.qr, md5: res.data.md5, expiresAt };
  }

  /**
   * Bakong Open API payment check. errorCode 1 ("transaction could not be
   * found") is the normal not-paid-yet state, not an error.
   */
  async checkByMd5(md5: string): Promise<PaymentCheck> {
    if (!this.apiConfigured) {
      throw new BadRequestException('Bakong API is not configured (set BAKONG_TOKEN in .env)');
    }
    const base = process.env.BAKONG_API_BASE_URL ?? 'https://api-bakong.nbc.gov.kh';
    const res = await fetch(`${base}/v1/check_transaction_by_md5`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.BAKONG_TOKEN}`,
      },
      body: JSON.stringify({ md5 }),
    });
    if (res.status === 401) {
      throw new BadRequestException(
        'Bakong token rejected — renew it via POST /v1/renew_token (tokens last ~3 months)',
      );
    }
    const body = (await res.json()) as {
      responseCode: number;
      errorCode: number | null;
      data?: { hash?: string };
    };
    if (body.responseCode === 0) {
      return { state: 'paid', hash: body.data?.hash };
    }
    if (body.errorCode === 3) {
      return { state: 'failed' };
    }
    return { state: 'unpaid' };
  }
}
