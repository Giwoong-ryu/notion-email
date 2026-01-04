import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { supabase } from "@/lib/supabase/admin";
import { processNewEmail } from "@/lib/gmail/processor";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);

  if (!session || !session.user?.email) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { data: user } = await supabase
    .from("users")
    .select("*")
    .eq("email", session.user.email)
    .single();

  if (!user) return new NextResponse("User not found", { status: 404 });

  // 이미 실행 중인지 체크
  if (user.last_sync_status === "running") {
    const lastSync = new Date(user.last_sync_at).getTime();
    const now = Date.now();
    if (now - lastSync < 30 * 60 * 1000) {
      return NextResponse.json({ message: "Already syncing" }, { status: 429 });
    }
  }

  try {
    await processNewEmail(user);
    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error("Manual Sync Failed:", e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
