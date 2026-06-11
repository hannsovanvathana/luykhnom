/**
 * Type declarations for bakong-khqr@1.0.20, written against the actual SDK
 * source and the official KHQR SDK Documentation v2.9 (May 2025).
 * See docs/bakong-khqr-notes.md in the project root.
 */
declare module 'bakong-khqr' {
  export interface KhqrOptionalData {
    /** khqrData.currency.usd (840) or .khr (116). Defaults to KHR. */
    currency?: number;
    /** Setting an amount makes the QR dynamic — expirationTimestamp becomes REQUIRED. */
    amount?: number;
    /** Unix milliseconds. Required for dynamic QR (SDK error 45). */
    expirationTimestamp?: number;
    merchantCategoryCode?: string;
    billNumber?: string;
    storeLabel?: string;
    terminalLabel?: string;
    mobileNumber?: string;
    accountInformation?: string;
    acquiringBank?: string;
    purposeOfTransaction?: string;
    languagePreference?: string;
    merchantNameAlternateLanguage?: string;
    merchantCityAlternateLanguage?: string;
    upiMerchantAccount?: string;
  }

  export class IndividualInfo {
    constructor(
      bakongAccountID: string,
      merchantName: string,
      merchantCity: string,
      optional?: KhqrOptionalData,
    );
  }

  export class MerchantInfo {
    constructor(
      bakongAccountID: string,
      merchantName: string,
      merchantCity: string,
      merchantID: string,
      acquiringBank: string,
      optional?: KhqrOptionalData,
    );
  }

  export class SourceInfo {
    constructor(appIconUrl: string, appName: string, appDeepLinkCallback: string);
  }

  export interface KHQRStatus {
    code: number;
    errorCode: number | null;
    message: string | null;
  }

  export interface KHQRResponse<T = unknown> {
    status: KHQRStatus;
    data: T | null;
  }

  export const khqrData: { currency: { usd: number; khr: number } };

  export class BakongKHQR {
    generateIndividual(info: IndividualInfo): KHQRResponse<{ qr: string; md5: string }>;
    generateMerchant(info: MerchantInfo): KHQRResponse<{ qr: string; md5: string }>;
    generateDeepLink(
      url: string,
      qr: string,
      sourceInfo: SourceInfo,
    ): Promise<KHQRResponse<{ shortLink: string }>>;
    static verify(qr: string): { isValid: boolean };
    static decode(qr: string): KHQRResponse<Record<string, unknown>>;
    static decodeNonKhqr(qr: string): KHQRResponse<Record<string, unknown>>;
  }
}
