import { decryptToken } from '@/lib/crypto/encrypt';
import { getHeader, getBody } from '@/lib/gmail/client';

interface NotionTokenData {
  access_token: string;
  workspace_id: string;
  workspace_name: string;
  bot_id: string;
}

export async function saveEmailToNotion(
  emailDetail: any,
  user: any,
  internalDate: bigint
): Promise<void> {
  if (!user.notion_token || !user.notion_database_id) {
    throw new Error('Notion not connected');
  }

  const tokenData: NotionTokenData = JSON.parse(decryptToken(user.notion_token));

  // 이메일 정보 추출
  const subject = getHeader(emailDetail, 'Subject') || '(제목 없음)';
  const from = getHeader(emailDetail, 'From') || '';
  const date = new Date(Number(internalDate)).toISOString();
  const gmailId = emailDetail.id;
  const labels = emailDetail.labelIds || [];

  // 본문 추출 (최대 2000자)
  let body = getBody(emailDetail);
  // HTML 태그 제거
  body = body.replace(/<[^>]*>/g, '').trim();
  // 2000자 제한
  if (body.length > 2000) {
    body = body.substring(0, 1997) + '...';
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
      properties: {
        Name: {
          title: [{ text: { content: subject.substring(0, 100) } }],
        },
        From: {
          rich_text: [{ text: { content: from.substring(0, 200) } }],
        },
        Date: {
          date: { start: date.split('T')[0] },
        },
        Preview: {
          rich_text: [{ text: { content: body.substring(0, 500) } }],
        },
        GmailID: {
          rich_text: [{ text: { content: gmailId } }],
        },
        LINK: {
          url: `https://mail.google.com/mail/u/0/#inbox/${gmailId}`,
        },
        Status: {
          select: { name: 'New' },
        },
        Labels: {
          multi_select: labels.slice(0, 10).map((label: string) => ({ name: label })),
        },
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Notion save failed:', errorText);
    throw new Error(`Notion save failed: ${response.status}`);
  }
}

// 중복 체크 (GmailID로)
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
