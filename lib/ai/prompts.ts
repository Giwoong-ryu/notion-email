// AI 분석 프롬프트 템플릿

export const EMAIL_ANALYSIS_PROMPT = `당신은 업무 이메일 분석 전문가입니다. 아래 이메일을 분석하여 JSON 형식으로 결과를 반환하세요.

## 이메일 정보
- 제목: {{subject}}
- 발신자: {{from}}
- 날짜: {{date}}
- 본문:
{{body}}

## 분석 요청
다음 JSON 형식으로 정확히 응답하세요. 다른 텍스트 없이 JSON만 출력:

{
  "summary": "이메일 내용을 3줄 이내로 요약. 핵심 내용과 요청사항 포함",
  "actionItems": ["수행해야 할 액션 1", "액션 2"],
  "priority": "urgent|important|normal|reference",
  "category": "meeting|report|review|approval|inquiry|newsletter|promotion|other",
  "emailType": "work|spam|newsletter|promotion",
  "deadline": "YYYY-MM-DD 형식 또는 null",
  "deadlineContext": "마감일 관련 원문 또는 null",
  "confidence": 0.0-1.0,
  "keywords": ["키워드1", "키워드2"],
  "sentiment": "positive|neutral|negative|urgent"
}

## 분류 기준

### priority (중요도)
- urgent: 24시간 내 대응 필요, 긴급 표현 포함
- important: 48시간 내 대응 필요, 상사/중요 거래처
- normal: 일반 업무 메일
- reference: 참고용, 뉴스레터, 공지

### category (카테고리)
- meeting: 회의 요청/일정
- report: 보고서/리포트 관련
- review: 검토 요청
- approval: 승인 요청
- inquiry: 문의/질문
- newsletter: 뉴스레터/구독
- promotion: 홍보/광고
- other: 기타

### emailType (이메일 유형)
- work: 업무 관련 (받은편지함)
- spam: 스팸/광고 (스팸함)
- newsletter: 뉴스레터 (정보성)
- promotion: 프로모션 (정보성)

### confidence (신뢰도)
- 0.9 이상: 확실한 분석
- 0.7-0.9: 대체로 확실
- 0.7 미만: 불확실 (수동 검토 권장)

## 주의사항
1. 마감일은 반드시 YYYY-MM-DD 형식으로 변환
2. 명시적 마감일이 없으면 deadline: null
3. 스팸/광고 메일은 emailType을 정확히 분류
4. 한국어 이메일의 경우 한국어로 요약
5. JSON 외 다른 텍스트 출력 금지`;

export const SPAM_KEYWORDS = [
  // 광고/프로모션
  '할인', '이벤트', '프로모션', '세일', '무료', '특가', '한정',
  '쿠폰', '적립', '포인트', '경품', '당첨',
  // 영어 스팸 키워드
  'unsubscribe', 'opt-out', 'click here', 'limited time',
  'act now', 'free', 'discount', 'sale', 'offer',
  // 뉴스레터
  'newsletter', '뉴스레터', '주간', 'weekly', 'digest',
  // 수신거부
  '수신거부', '수신 거부', '구독 취소'
];

export const NEWSLETTER_DOMAINS = [
  'substack.com',
  'mailchimp.com',
  'sendgrid.net',
  'constantcontact.com',
  'campaign-archive.com',
  'list-manage.com',
  'noreply',
  'no-reply',
  'donotreply'
];

export function buildAnalysisPrompt(input: {
  subject: string;
  from: string;
  body: string;
  date: string;
}): string {
  // 본문 길이 제한 (토큰 절약)
  const truncatedBody = input.body.length > 3000
    ? input.body.substring(0, 3000) + '...[truncated]'
    : input.body;

  return EMAIL_ANALYSIS_PROMPT
    .replace('{{subject}}', input.subject)
    .replace('{{from}}', input.from)
    .replace('{{date}}', input.date)
    .replace('{{body}}', truncatedBody);
}
