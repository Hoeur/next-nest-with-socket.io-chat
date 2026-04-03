import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRoomDto } from './dto/create-room.dto';

@Injectable()
export class RoomsService {
  constructor(private prisma: PrismaService) {}

  async create(ownerId: string, dto: CreateRoomDto) {
    const existing = await this.prisma.room.findUnique({ where: { name: dto.name } });
    if (existing) throw new ConflictException('Room name already taken');

    const room = await this.prisma.room.create({
      data: {
        name: dto.name,
        description: dto.description,
        isPrivate: dto.isPrivate ?? false,
        ownerId,
        members: {
          create: { userId: ownerId, role: 'OWNER' },
        },
      },
      include: { owner: { select: { id: true, username: true, avatarUrl: true } } },
    });
    return room;
  }

  async findAll(userId: string) {
    return this.prisma.room.findMany({
      where: {
        OR: [
          { isPrivate: false },
          { members: { some: { userId } } },
        ],
      },
      include: {
        owner: { select: { id: true, username: true, avatarUrl: true } },
        _count: { select: { members: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const room = await this.prisma.room.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, username: true, avatarUrl: true } },
        members: {
          include: { user: { select: { id: true, username: true, avatarUrl: true } } },
        },
      },
    });
    if (!room) throw new NotFoundException('Room not found');
    return room;
  }

  async update(id: string, userId: string, data: { name?: string; description?: string }) {
    const room = await this.prisma.room.findUnique({ where: { id } });
    if (!room) throw new NotFoundException('Room not found');
    if (room.ownerId !== userId) throw new ForbiddenException('Only the owner can update this room');

    return this.prisma.room.update({ where: { id }, data });
  }

  async delete(id: string, userId: string) {
    const room = await this.prisma.room.findUnique({ where: { id } });
    if (!room) throw new NotFoundException('Room not found');
    if (room.ownerId !== userId) throw new ForbiddenException('Only the owner can delete this room');

    await this.prisma.room.delete({ where: { id } });
  }

  async join(roomId: string, userId: string) {
    const room = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException('Room not found');

    const existing = await this.prisma.roomMember.findUnique({
      where: { userId_roomId: { userId, roomId } },
    });
    if (existing) throw new ConflictException('Already a member');

    return this.prisma.roomMember.create({ data: { userId, roomId } });
  }

  async leave(roomId: string, userId: string) {
    const room = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException('Room not found');
    if (room.ownerId === userId) throw new ForbiddenException('Owner cannot leave; delete the room instead');

    await this.prisma.roomMember.delete({
      where: { userId_roomId: { userId, roomId } },
    });
  }

  async isMember(roomId: string, userId: string): Promise<boolean> {
    const member = await this.prisma.roomMember.findUnique({
      where: { userId_roomId: { userId, roomId } },
    });
    return !!member;
  }
}
