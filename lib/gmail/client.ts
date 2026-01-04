import { google, gmail_v1 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { decryptToken } from '@/lib/crypto/encrypt';

export function getGmailClient(encryptedToken: string): gmail_v1.Gmail {
  const tokenData = JSON.parse(decryptToken(encryptedToken));

  const oauth2Client = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID!,
    process.env.GOOGLE_CLIENT_SECRET!
  );

  oauth2Client.setCredentials({
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token,
    expiry_date: tokenData.expires_at,
  });

  return google.gmail({ version: 'v1', auth: oauth2Client });
}

export function getHeader(message: any, name: string): string {
  const headers = message.payload?.headers || [];
  const header = headers.find((h: any) => h.name === name);
  return header?.value || '';
}

export function getBody(message: any): string {
  const payload = message.payload;

  // 단일 파트 메시지
  if (payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64').toString('utf-8');
  }

  // 멀티파트 메시지
  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return Buffer.from(part.body.data, 'base64').toString('utf-8');
      }
    }
    for (const part of payload.parts) {
      if (part.mimeType === 'text/html' && part.body?.data) {
        return Buffer.from(part.body.data, 'base64').toString('utf-8');
      }
    }
  }

  return '';
}
