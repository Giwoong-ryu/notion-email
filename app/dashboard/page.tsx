import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase/admin";
import { DashboardClient } from "./client";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);

  if (!session || !session.user?.email) {
    redirect("/");
  }

  // 1. 사용자 정보 가져오기
  const { data: user } = await supabase
    .from("users")
    .select("*")
    .eq("email", session.user.email)
    .single();

  if (!user) {
    return <div className="p-8">사용자 정보를 찾을 수 없습니다.</div>;
  }

  // 2. 오늘 날짜 통계 계산 (UTC 기준)
  const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD

  // 전체 처리량 (오늘)
  const { count: totalCount } = await supabase
    .from("processing_logs")
    .select("*", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("processed_at", `${today}T00:00:00Z`);

  // 성공 처리량 (오늘)
  const { count: successCount } = await supabase
    .from("processing_logs")
    .select("*", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("status", "success")
    .gte("processed_at", `${today}T00:00:00Z`);

  // 실패/Dead 처리량 (오늘)
  const { count: failCount } = await supabase
    .from("processing_logs")
    .select("*", { count: "exact", head: true })
    .eq("user_id", user.id)
    .neq("status", "success")
    .gte("processed_at", `${today}T00:00:00Z`);

  // 3. 최근 활동 로그 (5개)
  const { data: recentLogs } = await supabase
    .from("processing_logs")
    .select("*")
    .eq("user_id", user.id)
    .order("processed_at", { ascending: false })
    .limit(5);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b px-6 py-4 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center gap-2">
          <div className="bg-black text-white p-1 rounded font-bold text-sm">EN</div>
          <h1 className="font-semibold text-lg">Email to Notion</h1>
        </div>
        <div className="flex items-center gap-4">
          <div className="h-8 w-8 rounded-full bg-gray-200 flex items-center justify-center text-sm font-medium text-gray-600">
            {session.user.name?.[0] || "U"}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        <DashboardClient
          user={user}
          stats={{
            total: totalCount || 0,
            success: successCount || 0,
            failed: failCount || 0,
          }}
          recentLogs={recentLogs || []}
        />
      </main>
    </div>
  );
}
