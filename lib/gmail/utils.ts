// Gmail 메시지에서 헤더 추출
export function getHeader(message: any, name: string): string {
  const headers = message.payload?.headers || [];
  const header = headers.find((h: any) => h.name === name);
  return header?.value || '';
}

// Gmail 메시지에서 본문 추출
export function getBody(message: any): string {
  const payload = message.payload;

  // 단일 파트 메시지
  if (payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64').toString('utf-8');
  }

  // 멀티파트 메시지
  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return Buffer.from(part.body.data, 'base64').toString('utf-8');
      }
    }
    for (const part of payload.parts) {
      if (part.mimeType === 'text/html' && part.body?.data) {
        return Buffer.from(part.body.data, 'base64').toString('utf-8');
      }
    }
  }

  return '';
}
