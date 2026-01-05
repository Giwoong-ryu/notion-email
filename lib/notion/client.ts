import { decryptToken } from '@/lib/crypto/encrypt';
import { getHeader, getBody } from '@/lib/gmail/client';
import { EmailAnalysis, Priority, Category } from '@/lib/ai/types';

interface NotionTokenData {
  access_token: string;
  workspace_id: string;
  workspace_name: string;
  bot_id: string;
}

// 중요도 -> Notion Select 매핑 (한글)
const PRIORITY_MAP: Record<Priority, { name: string }> = {
  urgent: { name: '긴급' },
  important: { name: '중요' },
  normal: { name: '보통' },
  reference: { name: '참고' },
};

// 카테고리 -> Notion Select 매핑 (한글)
const CATEGORY_MAP: Record<Category, { name: string }> = {
  meeting: { name: '회의' },
  report: { name: '보고서' },
  review: { name: '검토' },
  approval: { name: '승인' },
  inquiry: { name: '문의' },
  newsletter: { name: '뉴스레터' },
  promotion: { name: '프로모션' },
  other: { name: '기타' },
};

/**
 * 이메일을 Notion에 저장 (AI 분석 결과 포함)
 */
export async function saveEmailToNotion(
  emailDetail: any,
  user: any,
  internalDate: bigint,
  analysis?: EmailAnalysis | null
): Promise<void> {
  if (!user.notion_token || !user.notion_database_id) {
    throw new Error('Notion not connected');
  }

  const tokenData: NotionTokenData = JSON.parse(decryptToken(user.notion_token));

  // 이메일 정보 추출
  const subject = getHeader(emailDetail, 'Subject') || '(No Subject)';
  const from = getHeader(emailDetail, 'From') || '';
  const date = new Date(Number(internalDate)).toISOString();
  const gmailId = emailDetail.id;

  // 본문 추출 (최대 2000자)
  let body = getBody(emailDetail);
  body = body.replace(/<[^>]*>/g, '').trim();
  if (body.length > 2000) {
    body = body.substring(0, 1997) + '...';
  }

  // Notion 프로퍼티 구성 (한글 컬럼명)
  const properties: any = {
    // 1. 제목
    제목: {
      title: [{ text: { content: subject.substring(0, 100) } }],
    },
    // 4. 발신자
    발신자: {
      rich_text: [{ text: { content: from.substring(0, 200) } }],
    },
    // 5. 도착시간
    도착시간: {
      date: { start: date },
    },
    // 7. 링크
    링크: {
      url: `https://mail.google.com/mail/u/0/#inbox/${gmailId}`,
    },
    // 8. Gmail ID (중복 방지용)
    GmailID: {
      rich_text: [{ text: { content: gmailId } }],
    },
  };

  // AI 분석 결과가 있으면 추가
  if (analysis) {
    // 6. 요약
    properties.요약 = {
      rich_text: [{ text: { content: analysis.summary.substring(0, 2000) } }],
    };

    // 2. 중요도
    const priorityInfo = PRIORITY_MAP[analysis.priority];
    properties.중요도 = {
      select: { name: priorityInfo.name },
    };

    // 3. 카테고리
    const categoryInfo = CATEGORY_MAP[analysis.category];
    properties.카테고리 = {
      select: { name: categoryInfo.name },
    };
  } else {
    // AI 분석 없을 때 기본값
    properties.중요도 = {
      select: { name: '보통' },
    };
    properties.카테고리 = {
      select: { name: '기타' },
    };
    properties.요약 = {
      rich_text: [{ text: { content: body.substring(0, 500) } }],
    };
  }

  // Notion 페이지 생성
  const response = await fetch('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${tokenData.access_token}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      parent: { database_id: user.notion_database_id },
      properties,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Notion save failed:', errorText);
    throw new Error(`Notion save failed: ${response.status}`);
  }
}

/**
 * 중복 체크 (GmailID로)
 */
export async function checkDuplicateInNotion(
  gmailId: string,
  user: any
): Promise<boolean> {
  if (!user.notion_token || !user.notion_database_id) {
    return false;
  }

  const tokenData: NotionTokenData = JSON.parse(decryptToken(user.notion_token));

  const response = await fetch(`https://api.notion.com/v1/databases/${user.notion_database_id}/query`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${tokenData.access_token}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      filter: {
        property: 'GmailID',
        rich_text: {
          equals: gmailId,
        },
      },
      page_size: 1,
    }),
  });

  if (!response.ok) {
    return false;
  }

  const data = await response.json();
  return data.results.length > 0;
}
