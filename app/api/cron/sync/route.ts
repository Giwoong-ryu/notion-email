import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase/admin';
import { processNewEmail } from '@/lib/gmail/processor';

function chunkArray<T>(array: T[], size: number): T[][] {
  const result = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
}

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  // Stuck User 구출 로직 (30분 이상 running인 경우)
  const STUCK_TIMEOUT = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  const { data: users, error } = await supabase
    .from('users')
    .select('*')
    .eq('is_disconnected', false)
    .not('gmail_token', 'is', null)
    .not('notion_access_token', 'is', null)
    .not('notion_database_id', 'is', null)
    .or(`last_sync_status.neq.running,last_sync_at.lt.${STUCK_TIMEOUT}`)
    .limit(50);

  if (error) {
    console.error('Cron DB Error:', error);
    return NextResponse.json({ error: 'DB Error' }, { status: 500 });
  }

  if (!users || users.length === 0) {
    return NextResponse.json({ processed: 0, message: 'No users to sync' });
  }

  const CONCURRENCY = 5;
  const chunks = chunkArray(users, CONCURRENCY);
  const results = { success: 0, failed: 0 };

  for (const chunk of chunks) {
    await Promise.allSettled(chunk.map(async (user) => {
      try {
        await processNewEmail(user);
        results.success++;
      } catch (e) {
        console.error(`Sync Failed User:${user.id}`, e);
        results.failed++;
        await supabase.from('users').update({
           last_sync_status: 'stopped_system_error',
           last_sync_error: 'cron_crash'
        }).eq('id', user.id);
      }
    }));
    await new Promise(r => setTimeout(r, 1000));
  }

  return NextResponse.json({ message: 'Done', stats: results });
}
