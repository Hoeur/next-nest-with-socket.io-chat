import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { DmService } from './dm.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('dm')
@UseGuards(JwtAuthGuard)
export class DmController {
  constructor(private dmService: DmService) {}

  @Get()
  getConversations(@CurrentUser('id') userId: string) {
    return this.dmService.getConversations(userId);
  }

  @Get(':userId')
  getThread(
    @CurrentUser('id') currentUserId: string,
    @Param('userId') otherUserId: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.dmService.getThread(currentUserId, otherUserId, cursor, limit ? parseInt(limit) : 50);
  }
}
