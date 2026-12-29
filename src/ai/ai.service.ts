import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly openai: OpenAI | null;

  constructor() {
    this.openai = process.env.OPENAI_API_KEY
      ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
      : null;
  }

  async suggestReply(messageBody: string): Promise<string> {
    if (!this.openai) {
      this.logger.warn('OPENAI_API_KEY is not set, returning a placeholder suggestion');
      return `[AI: Reply to "${messageBody.slice(0, 30)}..."]`;
    }

    const completion = await this.openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'Suggest one brief, natural reply to the following message. Reply with only the suggested text, nothing else.',
        },
        { role: 'user', content: messageBody },
      ],
      max_tokens: 80,
      temperature: 0.7,
    });

    return completion.choices[0]?.message?.content?.trim() ?? '';
  }
}
