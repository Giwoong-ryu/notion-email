"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  FileText,
  Mail,
  ShieldAlert,
  Link2,
  ExternalLink
} from "lucide-react";

export function DashboardClient({ user, stats, recentLogs }: any) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isSyncing, setIsSyncing] = useState(false);
  const [showNotionSuccess, setShowNotionSuccess] = useState(false);

  // URL 파라미터로 Notion 연결 성공 여부 확인
  useEffect(() => {
    if (searchParams.get("success") === "notion_connected") {
      setShowNotionSuccess(true);
      // URL 정리
      router.replace("/dashboard");
      // 3초 후 메시지 숨김
      setTimeout(() => setShowNotionSuccess(false), 5000);
    }
  }, [searchParams, router]);

  const handleNotionConnect = () => {
    window.location.href = "/api/notion/auth";
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/sync/manual", { method: "POST" });
      if (!res.ok) throw new Error("Sync failed");
      router.refresh();
    } catch (e) {
      alert("동기화 요청 실패: 잠시 후 다시 시도해주세요.");
    } finally {
      setIsSyncing(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "success": return "bg-green-100 text-green-700";
      case "failed": return "bg-yellow-100 text-yellow-700";
      case "dead": return "bg-red-100 text-red-700";
      default: return "bg-gray-100 text-gray-700";
    }
  };

  const lastSyncTime = user.last_sync_at
    ? new Date(user.last_sync_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : "Never";

  const userStatus = user.last_sync_status === 'running' ? 'Syncing...' : 'Active';
  const statusColor = user.last_sync_status === 'running' ? 'text-blue-600' : 'text-green-600';

  const isNotionConnected = !!user.notion_database_id;

  return (
    <>
      {/* Notion 연결 성공 메시지 */}
      {showNotionSuccess && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-green-600" />
          <p className="text-green-800 font-medium">Notion이 성공적으로 연결되었습니다! 이메일 데이터베이스가 자동 생성되었습니다.</p>
        </div>
      )}

      {/* Notion 연결 필요 알림 */}
      {!isNotionConnected && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-amber-600" />
            <div>
              <p className="text-amber-800 font-medium">Notion 연결이 필요합니다</p>
              <p className="text-amber-600 text-sm">이메일을 저장할 Notion 워크스페이스를 연결해주세요.</p>
            </div>
          </div>
          <button
            onClick={handleNotionConnect}
            className="bg-black hover:bg-gray-800 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-all"
          >
            <Link2 className="h-4 w-4" />
            Notion 연결하기
          </button>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl border shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-gray-500 text-sm font-medium">Emails Processed Today</p>
              <h3 className="text-3xl font-bold mt-2">{stats.total}</h3>
              <p className="text-xs text-gray-400 mt-1">All incoming emails</p>
            </div>
            <div className="p-2 bg-gray-50 rounded-lg">
              <Mail className="h-5 w-5 text-gray-600" />
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-gray-500 text-sm font-medium">Saved to Notion</p>
              <h3 className="text-3xl font-bold mt-2">{stats.success}</h3>
              <p className="text-xs text-gray-400 mt-1">Successfully synced</p>
            </div>
            <div className="p-2 bg-gray-50 rounded-lg">
              <FileText className="h-5 w-5 text-gray-600" />
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-gray-500 text-sm font-medium">Spam/Error Filtered</p>
              <h3 className="text-3xl font-bold mt-2">{stats.failed}</h3>
              <p className="text-xs text-gray-400 mt-1">Automatically blocked/failed</p>
            </div>
            <div className="p-2 bg-gray-50 rounded-lg">
              <ShieldAlert className="h-5 w-5 text-gray-600" />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Activity List */}
        <div className="lg:col-span-2 bg-white rounded-xl border shadow-sm p-6">
          <h3 className="font-semibold text-lg mb-4">Recent Activity</h3>
          <div className="space-y-4">
            {recentLogs.length === 0 ? (
              <p className="text-gray-500 text-sm">아직 처리된 이메일이 없습니다.</p>
            ) : (
              recentLogs.map((log: any) => (
                <div key={log.id} className="flex items-center justify-between p-3 hover:bg-gray-50 rounded-lg transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-gray-100 rounded-full">
                      <Mail className="h-4 w-4 text-gray-600" />
                    </div>
                    <div>
                      <p className="font-medium text-sm text-gray-900">
                        Email Processed
                        <span className="text-gray-400 font-normal ml-2 text-xs">#{log.gmail_id.substring(0, 8)}</span>
                      </p>
                      <p className="text-xs text-gray-500">
                        {log.error_message ? `Error: ${log.error_message}` : "Synced to Notion database"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                     <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(log.status)}`}>
                        {log.status === 'success' ? 'Success' : log.status}
                     </span>
                     <span className="text-xs text-gray-400">
                        {new Date(log.processed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                     </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Sync Status Card */}
        <div className="bg-white rounded-xl border shadow-sm p-6">
          <h3 className="font-semibold text-lg mb-6">Sync Status</h3>

          <div className="bg-gray-50 rounded-xl p-6 mb-6">
             <div className="flex items-center gap-3 mb-2">
                <Clock className="h-5 w-5 text-gray-500" />
                <span className="text-sm font-medium text-gray-600">Auto Sync</span>
             </div>
             <p className="text-2xl font-bold text-gray-900">Active</p>
          </div>

          <div className="space-y-4 mb-8">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Last sync</span>
              <span className="font-medium">{lastSyncTime}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Status</span>
              <span className={`font-medium ${statusColor}`}>{userStatus}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Auto-sync</span>
              <span className="font-medium text-green-600">Enabled</span>
            </div>
          </div>

          <button
            onClick={handleSync}
            disabled={isSyncing || user.last_sync_status === 'running' || !isNotionConnected}
            className="w-full bg-black hover:bg-gray-800 text-white font-medium py-3 rounded-lg flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
            {!isNotionConnected ? "Notion 연결 필요" : isSyncing ? "Syncing..." : "Sync Now"}
          </button>
        </div>
      </div>
    </>
  );
}
