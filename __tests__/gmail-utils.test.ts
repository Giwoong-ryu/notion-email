import { getHeader, getBody } from '@/lib/gmail/utils';

describe('Gmail Utils', () => {
  describe('getHeader', () => {
    it('should extract header value by name', () => {
      const message = {
        payload: {
          headers: [
            { name: 'Subject', value: 'Test Email' },
            { name: 'From', value: 'sender@example.com' },
          ],
        },
      };

      expect(getHeader(message, 'Subject')).toBe('Test Email');
      expect(getHeader(message, 'From')).toBe('sender@example.com');
    });

    it('should return empty string for missing header', () => {
      const message = {
        payload: {
          headers: [{ name: 'Subject', value: 'Test' }],
        },
      };

      expect(getHeader(message, 'Date')).toBe('');
    });

    it('should handle message without headers', () => {
      const message = { payload: {} };
      expect(getHeader(message, 'Subject')).toBe('');
    });

    it('should handle null/undefined payload', () => {
      expect(getHeader({}, 'Subject')).toBe('');
      expect(getHeader({ payload: null }, 'Subject')).toBe('');
    });
  });

  describe('getBody', () => {
    it('should extract body from single part message', () => {
      const message = {
        payload: {
          body: {
            data: Buffer.from('Hello World').toString('base64'),
          },
        },
      };

      expect(getBody(message)).toBe('Hello World');
    });

    it('should extract plain text from multipart message', () => {
      const message = {
        payload: {
          parts: [
            {
              mimeType: 'text/plain',
              body: { data: Buffer.from('Plain text content').toString('base64') },
            },
            {
              mimeType: 'text/html',
              body: { data: Buffer.from('<p>HTML content</p>').toString('base64') },
            },
          ],
        },
      };

      expect(getBody(message)).toBe('Plain text content');
    });

    it('should fallback to HTML if no plain text', () => {
      const message = {
        payload: {
          parts: [
            {
              mimeType: 'text/html',
              body: { data: Buffer.from('<p>HTML only</p>').toString('base64') },
            },
          ],
        },
      };

      expect(getBody(message)).toBe('<p>HTML only</p>');
    });

    it('should return empty string for empty message', () => {
      const message = { payload: {} };
      expect(getBody(message)).toBe('');
    });

    it('should handle Korean text correctly', () => {
      const message = {
        payload: {
          body: {
            data: Buffer.from('안녕하세요 테스트입니다').toString('base64'),
          },
        },
      };

      expect(getBody(message)).toBe('안녕하세요 테스트입니다');
    });
  });
});
