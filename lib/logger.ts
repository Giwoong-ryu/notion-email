type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogContext {
  userId?: string;
  gmailId?: string;
  action?: string;
  [key: string]: unknown;
}

class Logger {
  private isDev = process.env.NODE_ENV === 'development';

  private formatMessage(level: LogLevel, message: string, context?: LogContext): string {
    const timestamp = new Date().toISOString();
    const contextStr = context ? ` ${JSON.stringify(context)}` : '';
    return `[${timestamp}] [${level.toUpperCase()}] ${message}${contextStr}`;
  }

  debug(message: string, context?: LogContext): void {
    if (this.isDev) {
      console.debug(this.formatMessage('debug', message, context));
    }
  }

  info(message: string, context?: LogContext): void {
    console.info(this.formatMessage('info', message, context));
  }

  warn(message: string, context?: LogContext): void {
    console.warn(this.formatMessage('warn', message, context));
  }

  error(message: string, error?: Error | unknown, context?: LogContext): void {
    const errorInfo = error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : error;

    console.error(this.formatMessage('error', message, {
      ...context,
      error: errorInfo,
    }));
  }

  // Sync-specific logging
  syncStart(userId: string): void {
    this.info('Sync started', { userId, action: 'sync_start' });
  }

  syncSuccess(userId: string, processedCount: number): void {
    this.info('Sync completed successfully', {
      userId,
      action: 'sync_success',
      processedCount
    });
  }

  syncFailed(userId: string, error: Error | unknown): void {
    this.error('Sync failed', error, { userId, action: 'sync_failed' });
  }

  emailProcessed(
    userId: string,
    gmailId: string,
    status: 'success' | 'failed' | 'filtered' | 'needs_review',
    metadata?: { confidence?: number; emailType?: string }
  ): void {
    const context = { userId, gmailId, action: 'email_processed', status, ...metadata };

    switch (status) {
      case 'success':
        this.debug('Email processed', context);
        break;
      case 'filtered':
        this.debug('Email filtered (spam/promotion)', context);
        break;
      case 'needs_review':
        this.info('Email processed (needs review - low confidence)', context);
        break;
      case 'failed':
        this.warn('Email processing failed', context);
        break;
    }
  }

  notionSaveError(userId: string, gmailId: string, error: Error | unknown): void {
    this.error('Failed to save to Notion', error, {
      userId,
      gmailId,
      action: 'notion_save_failed'
    });
  }

  authError(userId: string, errorType: string): void {
    this.warn('Authentication error', {
      userId,
      action: 'auth_error',
      errorType
    });
  }
}

export const logger = new Logger();
