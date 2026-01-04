import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase/admin";
import { encryptToken } from "@/lib/crypto/encrypt";

// Notion OAuth 콜백 처리
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  if (error) {
    console.error("Notion OAuth error:", error);
    return NextResponse.redirect(
      `${process.env.NEXTAUTH_URL}/dashboard?error=notion_denied`
    );
  }

  if (!code || !state) {
    return NextResponse.redirect(
      `${process.env.NEXTAUTH_URL}/dashboard?error=invalid_request`
    );
  }

  // state에서 이메일 복원
  const userEmail = Buffer.from(state, "base64").toString("utf-8");

  try {
    // Notion OAuth 토큰 교환
    const tokenResponse = await fetch("https://api.notion.com/v1/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(
          `${process.env.NOTION_CLIENT_ID}:${process.env.NOTION_CLIENT_SECRET}`
        ).toString("base64")}`,
      },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code,
        redirect_uri: `${process.env.NEXTAUTH_URL}/api/notion/callback`,
      }),
    });

    if (!tokenResponse.ok) {
      const errorData = await tokenResponse.text();
      console.error("Notion token exchange failed:", errorData);
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL}/dashboard?error=token_exchange_failed`
      );
    }

    const tokenData = await tokenResponse.json();
    console.log("Notion token response:", JSON.stringify(tokenData, null, 2));

    // 사용자가 선택한 페이지 ID 추출 (owner.user가 아닌 경우 duplicated_template_id 사용)
    const selectedPageId = tokenData.duplicated_template_id || null;

    // 토큰 암호화 (선택된 페이지 ID도 저장)
    const encryptedToken = encryptToken(
      JSON.stringify({
        access_token: tokenData.access_token,
        workspace_id: tokenData.workspace_id,
        workspace_name: tokenData.workspace_name,
        bot_id: tokenData.bot_id,
        selected_page_id: selectedPageId,
      })
    );

    // 사용자 정보 업데이트
    const { error: updateError } = await supabase
      .from("users")
      .update({
        notion_token: encryptedToken,
        updated_at: new Date().toISOString(),
      })
      .eq("email", userEmail);

    if (updateError) {
      console.error("Supabase update error:", updateError);
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL}/dashboard?error=db_update_failed`
      );
    }

    // 자동으로 데이터베이스 생성
    const createDbResponse = await fetch(
      `${process.env.NEXTAUTH_URL}/api/notion/create-database`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userEmail }),
      }
    );

    if (!createDbResponse.ok) {
      console.error("Database creation failed");
      // DB 생성 실패해도 일단 진행 (사용자가 나중에 재시도 가능)
    }

    return NextResponse.redirect(
      `${process.env.NEXTAUTH_URL}/dashboard?success=notion_connected`
    );
  } catch (err) {
    console.error("Notion callback error:", err);
    return NextResponse.redirect(
      `${process.env.NEXTAUTH_URL}/dashboard?error=unknown`
    );
  }
}
