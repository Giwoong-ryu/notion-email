"use client";

import { signIn, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function Home() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (session) {
      router.push("/dashboard");
    }
  }, [session, router]);

  if (status === "loading") {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p>로딩 중...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-white to-gray-100">
      <div className="text-center space-y-6 p-8">
        <div className="flex items-center justify-center gap-2 mb-4">
          <div className="bg-black text-white p-2 rounded font-bold">EN</div>
          <h1 className="text-3xl font-bold">Email to Notion</h1>
        </div>

        <p className="text-gray-600 max-w-md">
          Gmail 이메일을 자동으로 Notion 데이터베이스에 저장합니다.
        </p>

        <button
          onClick={() => signIn("google", { callbackUrl: "/dashboard" })}
          className="inline-block bg-black text-white px-6 py-3 rounded-lg font-medium hover:bg-gray-800 transition cursor-pointer"
        >
          Gmail로 시작하기
        </button>

        <p className="text-xs text-gray-400 mt-8">
          로그인 시 Gmail 읽기 권한만 요청합니다.
        </p>
      </div>
    </main>
  );
}
