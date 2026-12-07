import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FileEntity } from '@entities/file.entity';
import { FileTagEntity } from '@entities/file-tag.entity';
import { TagEntity } from '@entities/tag.entity';
import { AuditModule } from '@modules/audit/audit.module';
import { TagsController } from './tags.controller';
import { TagsService } from './tags.service';

@Module({
  imports: [TypeOrmModule.forFeature([TagEntity, FileTagEntity, FileEntity]), AuditModule],
  controllers: [TagsController],
  providers: [TagsService],
})
export class TagsModule {}