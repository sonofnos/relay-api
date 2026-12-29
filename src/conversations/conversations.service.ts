import { Injectable, ForbiddenException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Conversation, ConversationDocument } from './schemas/conversation.schema';

@Injectable()
export class ConversationsService {
  constructor(
    @InjectModel(Conversation.name)
    private readonly conversationModel: Model<ConversationDocument>,
  ) {}

  async startOrFind(userId: string, participantId: string): Promise<ConversationDocument> {
    const ids = [new Types.ObjectId(userId), new Types.ObjectId(participantId)].sort();
    const existing = await this.conversationModel
      .findOne({ participantIds: { $all: ids } })
      .exec();
    if (existing) return existing;
    return new this.conversationModel({ participantIds: ids }).save();
  }

  async findForUser(userId: string): Promise<ConversationDocument[]> {
    return this.conversationModel
      .find({ participantIds: new Types.ObjectId(userId) })
      .sort({ updatedAt: -1 })
      .exec();
  }

  async assertParticipant(conversationId: string, userId: string): Promise<ConversationDocument> {
    const convo = await this.conversationModel.findById(conversationId).exec();
    if (!convo) throw new ForbiddenException('Conversation not found');
    const isMember = convo.participantIds.some((id) => id.toString() === userId);
    if (!isMember) throw new ForbiddenException('Not a participant');
    return convo;
  }

  async touch(conversationId: string): Promise<void> {
    await this.conversationModel
      .findByIdAndUpdate(conversationId, { updatedAt: new Date() })
      .exec();
  }
}
