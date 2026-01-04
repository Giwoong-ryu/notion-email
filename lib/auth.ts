import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { supabase } from "@/lib/supabase/admin";
import { encryptToken } from "@/lib/crypto/encrypt";

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: 'https://www.googleapis.com/auth/gmail.readonly email profile',
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (!account || !user.email) return false;

      const encryptedToken = encryptToken(
        JSON.stringify({
          access_token: account.access_token,
          refresh_token: account.refresh_token,
          expires_at: account.expires_at,
        })
      );

      const { error } = await supabase.from('users').upsert({
        email: user.email,
        gmail_token: encryptedToken,
        terms_agreed_at: new Date().toISOString(),
      }, { onConflict: 'email' });

      if (error) {
        console.error('Supabase upsert error:', error);
        return false;
      }

      return true;
    },
  },
  pages: {
    signIn: '/auth/signin',
  },
};
