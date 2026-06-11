import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api';

type SignResult =
  | { mode: 'r2'; key: string; uploadUrl: string; publicUrl: string }
  | { mode: 'local' };

@Injectable({ providedIn: 'root' })
export class UploadService {
  private readonly http = inject(HttpClient);

  /** Uploads via presigned R2 PUT when configured, local API otherwise. */
  async uploadImage(blob: Blob): Promise<{ key: string }> {
    const sign = await firstValueFrom(
      this.http.post<SignResult>(`${API_BASE}/uploads/sign`, { contentType: blob.type }),
    );
    if (sign.mode === 'r2') {
      const put = await fetch(sign.uploadUrl, {
        method: 'PUT',
        body: blob,
        headers: { 'Content-Type': blob.type },
      });
      if (!put.ok) {
        throw new Error(`R2 upload failed (${put.status})`);
      }
      return { key: sign.key };
    }
    const form = new FormData();
    form.append('file', blob, 'photo.webp');
    const res = await firstValueFrom(
      this.http.post<{ key: string }>(`${API_BASE}/uploads/local`, form),
    );
    return { key: res.key };
  }
}

export function fileUrl(key: string): string {
  return `${API_BASE}/files?key=${encodeURIComponent(key)}`;
}
