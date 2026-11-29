import type { Logger } from '../logging/logger';

export interface OutboundEmail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/** Port for sending mail. Services depend on this, never on a vendor SDK. */
export interface EmailSender {
  send(message: OutboundEmail): Promise<void>;
}

/** Development driver: writes the message to the log instead of sending it. Production config forbids it. */
export class LogEmailSender implements EmailSender {
  constructor(private readonly logger: Logger) {}

  send(message: OutboundEmail): Promise<void> {
    this.logger.info(
      { to: message.to, subject: message.subject, text: message.text },
      'email (log driver, not sent)',
    );
    return Promise.resolve();
  }
}

/** Test driver: keeps messages in memory so tests can read the verification and reset links. */
export class MemoryEmailSender implements EmailSender {
  readonly sent: OutboundEmail[] = [];

  send(message: OutboundEmail): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }

  last(to: string): OutboundEmail | undefined {
    return [...this.sent].reverse().find((message) => message.to === to);
  }
}
