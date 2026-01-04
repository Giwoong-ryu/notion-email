# Email to Notion - 자동화 SaaS

Gmail 이메일을 자동으로 Notion 데이터베이스에 저장하는 서비스입니다.

## 핵심 기능

- Gmail OAuth 연동 (readonly 권한)
- Notion Database 자동 저장
- Dead Letter Queue (3회 재시도 패턴)
- Cursor Advancement (60분 Overlap 전략)
- 실시간 Dashboard UI

## 기술 스택

- **Frontend**: Next.js 15, React 19, Tailwind CSS
- **Backend**: Next.js App Router API
- **Database**: Supabase (PostgreSQL)
- **AI**: Gemini 2.5 Flash-Lite
- **Auth**: NextAuth.js (Google OAuth)
- **Deployment**: Vercel

## 프로젝트 구조

```
email-to-notion-app/
├── app/                    # Next.js App Router
│   ├── api/               # API 라우트
│   │   ├── auth/          # NextAuth
│   │   └── sync/          # 동기화 API
│   ├── dashboard/         # 대시보드 UI
│   ├── layout.tsx
│   └── page.tsx
├── lib/                   # 핵심 라이브러리
│   ├── supabase/         # Supabase 클라이언트
│   ├── gmail/            # Gmail API
│   ├── crypto/           # 암호화 유틸
│   └── auth.ts           # NextAuth 설정
├── supabase/
│   └── migrations/       # DB 스키마
└── package.json
```

## 로컬 개발 환경 설정

### 1. 패키지 설치

```bash
npm install
```

### 2. 환경변수 설정

`.env.local.example`을 복사하여 `.env.local` 생성 후 값 입력:

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_KEY=

# Google OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_API_KEY=

# NextAuth
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=

# Encryption (256-bit hex)
ENCRYPTION_KEY=
```

### 3. Supabase 마이그레이션

Supabase Dashboard에서 SQL Editor를 열고 다음 파일들을 순서대로 실행:

1. `supabase/migrations/20260103_init_schema.sql`
2. `supabase/migrations/20260103_dead_letter_queue.sql`

### 4. 개발 서버 실행

```bash
npm run dev
```

http://localhost:3000 접속

## 주요 패턴

### Dead Letter Queue

3회 재시도 후 'dead' 상태로 동결, 최초 에러 메시지 보존

```typescript
// lib/gmail/processor.ts
await supabase.rpc('upsert_retry_failed', {
  target_user_id: user.id,
  target_gmail_id: gmailId,
  target_hash: gmailIdHash,
  err_msg: error.message,
});
```

### Cursor Advancement

60분 Overlap으로 데이터 누락 방지, Forward-Only 커서 전진

```typescript
const SAFE_OVERLAP_MS = 60 * 60 * 1000; // 60분
const overlapStart = lastProcessed - BigInt(SAFE_OVERLAP_MS);
```

### Service Role 분리

RPC 호출은 service_role 클라이언트만 사용

```typescript
import { supabase } from '@/lib/supabase/admin'; // Service Role
```

## 배포

### Vercel 배포

```bash
vercel --prod
```

### 환경변수 설정

Vercel Dashboard에서 `.env.local`의 모든 환경변수 입력

### Gmail OAuth Redirect URL 업데이트

Google Cloud Console에서 Authorized redirect URIs 추가:

```
https://your-app.vercel.app/api/auth/callback/google
```

## 라이선스

MIT

## 작성일

2026-01-03
