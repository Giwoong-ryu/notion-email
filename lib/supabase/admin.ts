import { createClient } from '@supabase/supabase-js';

// Service Role용 (RPC 호출 전용)
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);
