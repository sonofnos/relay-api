import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { NotificationsService } from './notifications.service';
import { NotificationType } from './schemas/notification.schema';

interface NewMessageJobData {
  recipientId: string;
  senderId: string;
  messageId: string;
  conversationId: string;
  preview: string;
}

@Processor('notifications')
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(private readonly notificationsService: NotificationsService) {
    super();
  }

  async process(job: Job<NewMessageJobData>): Promise<void> {
    if (job.name === 'new-message') {
      await this.notificationsService.create({
        userId: job.data.recipientId,
        type: NotificationType.NEW_MESSAGE,
        payload: {
          senderId: job.data.senderId,
          messageId: job.data.messageId,
          conversationId: job.data.conversationId,
          preview: job.data.preview,
        },
      });

      // This is where a real push provider (OneSignal, FCM or APNs) would be called.
      this.logger.log(
        `Push stub, nothing was sent: user=${job.data.recipientId} preview="${job.data.preview}"`,
      );
    }
  }
}
