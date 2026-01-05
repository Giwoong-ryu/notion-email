import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { supabase } from "@/lib/supabase/admin";
import { decryptToken } from "@/lib/crypto/encrypt";

// Notion에 이메일 저장용 데이터베이스 자동 생성
export async function POST(request: NextRequest) {
  let userEmail: string;

  // 내부 호출 (콜백에서) 또는 직접 호출 확인
  const body = await request.json().catch((e) => {
    console.warn("Body parse failed:", e.message);
    return {};
  });

  if (body.userEmail) {
    // 내부 호출
    userEmail = body.userEmail;
  } else {
    // 직접 호출 - 세션 확인
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    userEmail = session.user.email;
  }

  try {
    // 사용자 정보 조회
    const { data: user, error: userError } = await supabase
      .from("users")
      .select("notion_token, notion_database_id")
      .eq("email", userEmail)
      .single();

    if (userError || !user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!user.notion_token) {
      return NextResponse.json(
        { error: "Notion not connected" },
        { status: 400 }
      );
    }

    // 이미 DB가 있으면 스킵
    if (user.notion_database_id) {
      return NextResponse.json({
        message: "Database already exists",
        database_id: user.notion_database_id,
      });
    }

    // 토큰 복호화
    const tokenData = JSON.parse(decryptToken(user.notion_token));

    // Step 1: 워크스페이스에서 페이지 검색하여 최상위 페이지 찾기
    // (워크스페이스 직접 생성은 API 제한으로 불가)
    const searchResponse = await fetch("https://api.notion.com/v1/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filter: { property: "object", value: "page" },
        page_size: 100,
      }),
    });

    if (!searchResponse.ok) {
      const errorText = await searchResponse.text();
      console.error("Notion search failed:", errorText);
      return NextResponse.json(
        { error: "Failed to search pages" },
        { status: 500 }
      );
    }

    const searchData = await searchResponse.json();

    // 최상위 페이지 찾기 (parent.type === "workspace")
    let parentPageId: string | null = null;

    for (const page of searchData.results) {
      if (page.parent?.type === "workspace") {
        parentPageId = page.id;
        console.log(`Found top-level page: ${page.id}`);
        break;
      }
    }

    // 최상위 페이지가 없으면 아무 페이지나 사용
    if (!parentPageId && searchData.results.length > 0) {
      parentPageId = searchData.results[0].id;
      console.log(`Using first available page: ${parentPageId}`);
    }

    // 페이지가 없으면 에러
    if (!parentPageId) {
      console.error("No pages found in Notion workspace");
      return NextResponse.json(
        { error: "No pages found. Please create a page in Notion first." },
        { status: 400 }
      );
    }

    // Step 2: 생성한 페이지 안에 데이터베이스 생성
    const createDbResponse = await fetch("https://api.notion.com/v1/databases", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent: { type: "page_id", page_id: parentPageId },
        is_inline: true,
        title: [{ type: "text", text: { content: "Emails" } }],
        properties: {
          // 1. 제목
          제목: { title: {} },
          // 2. 중요도
          중요도: {
            select: {
              options: [
                { name: "긴급", color: "red" },
                { name: "중요", color: "orange" },
                { name: "보통", color: "yellow" },
                { name: "참고", color: "green" },
              ],
            },
          },
          // 3. 카테고리
          카테고리: {
            select: {
              options: [
                { name: "회의", color: "blue" },
                { name: "보고서", color: "purple" },
                { name: "검토", color: "pink" },
                { name: "승인", color: "red" },
                { name: "문의", color: "yellow" },
                { name: "뉴스레터", color: "gray" },
                { name: "프로모션", color: "brown" },
                { name: "기타", color: "default" },
              ],
            },
          },
          // 4. 발신자
          발신자: { rich_text: {} },
          // 5. 도착시간
          도착시간: { date: {} },
          // 6. 요약
          요약: { rich_text: {} },
          // 7. 링크
          링크: { url: {} },
          // 8. Gmail ID (중복 방지용)
          GmailID: { rich_text: {} },
        },
      }),
    });

    if (!createDbResponse.ok) {
      const errorText = await createDbResponse.text();
      console.error("Notion database creation failed:", errorText);
      return NextResponse.json(
        { error: "Failed to create database" },
        { status: 500 }
      );
    }

    const dbData = await createDbResponse.json();

    // 사용자 정보에 database_id 저장
    const { error: updateError } = await supabase
      .from("users")
      .update({
        notion_database_id: dbData.id,
        updated_at: new Date().toISOString(),
      })
      .eq("email", userEmail);

    if (updateError) {
      console.error("Failed to save database ID:", updateError);
    }

    return NextResponse.json({
      success: true,
      database_id: dbData.id,
      database_url: dbData.url,
    });
  } catch (err) {
    console.error("Create database error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
