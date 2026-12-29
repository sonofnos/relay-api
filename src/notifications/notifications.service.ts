import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Notification, NotificationDocument, NotificationType } from './schemas/notification.schema';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  payload: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
  ) {}

  async create(input: CreateNotificationInput): Promise<NotificationDocument> {
    return new this.notificationModel({
      userId: new Types.ObjectId(input.userId),
      type: input.type,
      payload: input.payload,
    }).save();
  }

  async findForUser(userId: string, unreadOnly = false): Promise<NotificationDocument[]> {
    const query = unreadOnly
      ? { userId: new Types.ObjectId(userId), read: false }
      : { userId: new Types.ObjectId(userId) };
    return this.notificationModel.find(query).sort({ createdAt: -1 }).limit(50).exec();
  }

  async markRead(ids: string[]): Promise<number> {
    const result = await this.notificationModel
      .updateMany(
        { _id: { $in: ids.map((id) => new Types.ObjectId(id)) }, read: false },
        { $set: { read: true } },
      )
      .exec();
    return result.modifiedCount;
  }
}
