import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Message, MessageDocument } from './schemas/message.schema';

export interface SendMessageInput {
  conversationId: string;
  body: string;
}

@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(Message.name) private readonly messageModel: Model<MessageDocument>,
  ) {}

  async create(senderId: string, input: SendMessageInput): Promise<MessageDocument> {
    const message = new this.messageModel({
      conversationId: input.conversationId,
      senderId,
      body: input.body,
    });
    return message.save();
  }

  async findByConversation(
    conversationId: string,
    limit = 50,
    before?: Date,
  ): Promise<MessageDocument[]> {
    const query = before
      ? { conversationId, sentAt: { $lt: before } }
      : { conversationId };
    return this.messageModel
      .find(query)
      .sort({ sentAt: -1 })
      .limit(limit)
      .exec();
  }

  async findById(id: string): Promise<MessageDocument | null> {
    return this.messageModel.findById(id).exec();
  }

  async attachAiSuggestion(messageId: string, suggestion: string): Promise<void> {
    await this.messageModel
      .findByIdAndUpdate(messageId, { aiSuggestion: suggestion })
      .exec();
  }
}
