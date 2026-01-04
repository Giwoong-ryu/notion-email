import { decryptToken } from '@/lib/crypto/encrypt';
import { getHeader, getBody } from '@/lib/gmail/client';
import { EmailAnalysis, Priority, Category } from '@/lib/ai/types';

interface NotionTokenData {
  access_token: string;
  workspace_id: string;
  workspace_name: string;
  bot_id: string;
}

// 중요도 -> Notion Select 매핑
const PRIORITY_MAP: Record<Priority, { name: string; color: string }> = {
  urgent: { name: 'Urgent', color: 'red' },
  important: { name: 'Important', color: 'orange' },
  normal: { name: 'Normal', color: 'yellow' },
  reference: { name: 'Reference', color: 'green' },
};

// 카테고리 -> Notion Select 매핑
const CATEGORY_MAP: Record<Category, { name: string; color: string }> = {
  meeting: { name: 'Meeting', color: 'blue' },
  report: { name: 'Report', color: 'purple' },
  review: { name: 'Review', color: 'pink' },
  approval: { name: 'Approval', color: 'red' },
  inquiry: { name: 'Inquiry', color: 'yellow' },
  newsletter: { name: 'Newsletter', color: 'gray' },
  promotion: { name: 'Promotion', color: 'brown' },
  other: { name: 'Other', color: 'default' },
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
  const labels = emailDetail.labelIds || [];

  // 본문 추출 (최대 2000자)
  let body = getBody(emailDetail);
  body = body.replace(/<[^>]*>/g, '').trim();
  if (body.length > 2000) {
    body = body.substring(0, 1997) + '...';
  }

  // Notion 프로퍼티 구성
  const properties: any = {
    // 기본 필드
    Name: {
      title: [{ text: { content: subject.substring(0, 100) } }],
    },
    From: {
      rich_text: [{ text: { content: from.substring(0, 200) } }],
    },
    Date: {
      date: { start: date.split('T')[0] },
    },
    GmailID: {
      rich_text: [{ text: { content: gmailId } }],
    },
    LINK: {
      url: `https://mail.google.com/mail/u/0/#inbox/${gmailId}`,
    },
    Labels: {
      multi_select: labels.slice(0, 10).map((label: string) => ({ name: label })),
    },
  };

  // AI 분석 결과가 있으면 추가
  if (analysis) {
    // Summary (AI 요약)
    properties.Summary = {
      rich_text: [{ text: { content: analysis.summary.substring(0, 2000) } }],
    };

    // ActionItems (액션 아이템)
    if (analysis.actionItems.length > 0) {
      properties.ActionItems = {
        rich_text: [{ text: { content: analysis.actionItems.join('\n').substring(0, 2000) } }],
      };
    }

    // Priority (중요도)
    const priorityInfo = PRIORITY_MAP[analysis.priority];
    properties.Priority = {
      select: { name: priorityInfo.name },
    };

    // Category (카테고리)
    const categoryInfo = CATEGORY_MAP[analysis.category];
    properties.Category = {
      select: { name: categoryInfo.name },
    };

    // Deadline (마감일)
    if (analysis.deadline) {
      properties.Deadline = {
        date: { start: analysis.deadline },
      };
    }

    // Status
    properties.Status = {
      select: { name: analysis.priority === 'urgent' ? 'Urgent' : 'New' },
    };

    // Confidence (신뢰도)
    properties.Confidence = {
      number: Math.round(analysis.confidence * 100),
    };
  } else {
    // AI 분석 없을 때 기본값
    properties.Status = {
      select: { name: 'New' },
    };
    properties.Preview = {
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
