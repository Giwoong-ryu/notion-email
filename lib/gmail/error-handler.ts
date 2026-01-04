import { supabase } from '@/lib/supabase/admin';

export async function handleGmailError(error: any, userId: string): Promise<boolean> {
  const status = error?.response?.status || error?.code || 500;
  const errorBody = error?.response?.data;
  const errorMsg = JSON.stringify(errorBody || {}) + (error?.message || '');

  const updateStatus = async (status: string, reason: string) => {
    await supabase.from('users').update({
      last_sync_status: status,
      last_sync_error: reason,
      last_sync_at: new Date().toISOString()
    }).eq('id', userId);
  };

  // 1. Fatal Auth Error
  const isFatal = errorMsg.includes('invalid_grant') || errorMsg.includes('token_revoked');
  if (isFatal) {
    console.warn(`[User ${userId}] Fatal Auth: Disconnecting.`);
    await supabase.from('users').update({
      is_disconnected: true,
      gmail_token: null,
      disconnection_reason: 'invalid_grant',
      last_sync_status: 'stopped_auth'
    }).eq('id', userId);
    return true;
  }

  // 2. Repeated Auth Error (RPC 호출)
  if (status === 401 || status === 403) {
    const { data, error: rpcError } = await supabase
      .rpc('update_auth_error_stats', { target_user_id: userId });

    if (rpcError) {
      console.error('RPC Error:', rpcError);
      return false;
    }

    const newCount = typeof data === 'number' ? data : (Array.isArray(data) ? data[0] : 0);
    if (newCount >= 5) {
      console.warn(`[User ${userId}] Repeated 401: Disconnecting.`);
      await supabase.from('users').update({
        is_disconnected: true,
        gmail_token: null,
        disconnection_reason: 'repeated_auth_fail',
        last_sync_status: 'stopped_auth'
      }).eq('id', userId);
      return true;
    }
    return false;
  }

  // 3. Rate Limit / Server Error
  if (status === 429 || status >= 500) {
    console.warn(`[User ${userId}] Gmail Server Error (${status}): Stopping batch.`);
    await updateStatus('stopped_rate_limit', `http_${status}`);
    return true;
  }

  throw error;
}
