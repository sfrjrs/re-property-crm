import { Module } from '@nestjs/common';
import { EmailSender } from './email.sender.js';

@Module({
  providers: [EmailSender],
  exports: [EmailSender],
})
export class EmailModule {}
