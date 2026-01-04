import { google, gmail_v1 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { decryptToken } from '@/lib/crypto/encrypt';

// Re-export utils for backwards compatibility
export { getHeader, getBody } from './utils';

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
