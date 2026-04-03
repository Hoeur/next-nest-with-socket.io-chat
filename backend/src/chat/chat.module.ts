import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ChatGateway } from './chat.gateway';
import { MessagesModule } from '../messages/messages.module';
import { DmModule } from '../direct-messages/dm.module';
import { RoomsModule } from '../rooms/rooms.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [MessagesModule, DmModule, RoomsModule, UsersModule, JwtModule.register({})],
  providers: [ChatGateway],
})
export class ChatModule {}
