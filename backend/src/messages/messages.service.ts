import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MessagesService {
  constructor(private prisma: PrismaService) {}

  async create(authorId: string, roomId: string, content: string) {
    return this.prisma.message.create({
      data: { authorId, roomId, content },
      include: {
        author: { select: { id: true, username: true, avatarUrl: true } },
      },
    });
  }

  async findByRoom(roomId: string, cursor?: string, limit = 50) {
    const messages = await this.prisma.message.findMany({
      where: { roomId },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { createdAt: 'desc' },
      include: {
        author: { select: { id: true, username: true, avatarUrl: true } },
      },
    });

    const hasMore = messages.length > limit;
    if (hasMore) messages.pop();

    return {
      messages: messages.reverse(),
      nextCursor: hasMore ? messages[0]?.id : null,
    };
  }

  async update(id: string, userId: string, content: string) {
    const message = await this.prisma.message.findUnique({ where: { id } });
    if (!message) throw new NotFoundException('Message not found');
    if (message.authorId !== userId) throw new ForbiddenException('Cannot edit this message');

    return this.prisma.message.update({
      where: { id },
      data: { content, edited: true },
      include: {
        author: { select: { id: true, username: true, avatarUrl: true } },
      },
    });
  }

  async delete(id: string, userId: string) {
    const message = await this.prisma.message.findUnique({ where: { id } });
    if (!message) throw new NotFoundException('Message not found');
    if (message.authorId !== userId) throw new ForbiddenException('Cannot delete this message');

    await this.prisma.message.delete({ where: { id } });
  }
}
