import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
  WsException,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { MessagesService } from '../messages/messages.service';
import { DmService } from '../direct-messages/dm.service';
import { RoomsService } from '../rooms/rooms.service';
import { UsersService } from '../users/users.service';

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private messagesService: MessagesService,
    private dmService: DmService,
    private roomsService: RoomsService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private usersService: UsersService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.split(' ')[1];

      if (!token) {
        this.logger.warn(`Socket ${client.id} rejected: no token`);
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify(token, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });

      const user = await this.usersService.findById(payload.sub);
      if (!user) {
        client.disconnect();
        return;
      }

      client.data.user = user;
      this.logger.log(`Socket connected: ${user.username} (${client.id})`);
    } catch {
      this.logger.warn(`Socket ${client.id} rejected: invalid token`);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const user = client.data?.user;
    if (user) {
      this.logger.log(`Socket disconnected: ${user.username} (${client.id})`);
      this.server.emit('user_offline', { userId: user.id });
    }
  }

  @SubscribeMessage('join_room')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const user = client.data?.user;
    if (!user) throw new WsException('Unauthorized');

    const isMember = await this.roomsService.isMember(data.roomId, user.id);
    if (!isMember) throw new WsException('Not a member of this room');

    client.join(`room:${data.roomId}`);
    this.logger.log(`${user.username} joined room:${data.roomId}`);

    client.to(`room:${data.roomId}`).emit('user_joined', {
      userId: user.id,
      username: user.username,
      roomId: data.roomId,
    });

    return { event: 'joined', roomId: data.roomId };
  }

  @SubscribeMessage('leave_room')
  async handleLeaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const user = client.data?.user;
    if (!user) return;

    client.leave(`room:${data.roomId}`);
    client.to(`room:${data.roomId}`).emit('user_left', {
      userId: user.id,
      username: user.username,
      roomId: data.roomId,
    });

    return { event: 'left', roomId: data.roomId };
  }

  @SubscribeMessage('send_message')
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string; content: string },
  ) {
    const user = client.data?.user;
    if (!user) throw new WsException('Unauthorized');

    const isMember = await this.roomsService.isMember(data.roomId, user.id);
    if (!isMember) throw new WsException('Not a member of this room');

    const message = await this.messagesService.create(user.id, data.roomId, data.content);
    this.logger.log(`Message from ${user.username} in room:${data.roomId}`);

    // Emit to everyone in the socket room (viewing it)
    this.server.to(`room:${data.roomId}`).emit('new_message', { message });
    // Also emit to all connected sockets so sidebar unread counts update
    this.server.emit('room_activity', { message });
    return { event: 'message_sent', message };
  }

  @SubscribeMessage('send_dm')
  async handleSendDm(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { receiverId: string; content: string },
  ) {
    const user = client.data?.user;
    if (!user) throw new WsException('Unauthorized');

    const dm = await this.dmService.send(user.id, data.receiverId, data.content);
    const dmRoom = `dm:${this.dmService.getDmRoomId(user.id, data.receiverId)}`;

    this.server.to(dmRoom).emit('new_dm', { dm });
    return { event: 'dm_sent', dm };
  }

  @SubscribeMessage('join_dm')
  handleJoinDm(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { userId: string },
  ) {
    const user = client.data?.user;
    if (!user) throw new WsException('Unauthorized');

    const dmRoom = `dm:${this.dmService.getDmRoomId(user.id, data.userId)}`;
    client.join(dmRoom);
    return { event: 'dm_joined', dmRoom };
  }

  @SubscribeMessage('typing_start')
  handleTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const user = client.data?.user;
    if (!user) return;

    client.to(`room:${data.roomId}`).emit('typing', {
      userId: user.id,
      username: user.username,
      roomId: data.roomId,
      isTyping: true,
    });
  }

  @SubscribeMessage('typing_stop')
  handleTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const user = client.data?.user;
    if (!user) return;

    client.to(`room:${data.roomId}`).emit('typing', {
      userId: user.id,
      username: user.username,
      roomId: data.roomId,
      isTyping: false,
    });
  }
}
