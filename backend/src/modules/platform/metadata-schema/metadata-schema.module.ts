import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileEntity,
  FileMetadataValueEntity,
  MetadataSchemaEntity,
} from '@entities/index';
import {
  FileMetadataController,
  MetadataSchemaController,
} from './metadata-schema.controller';
import { MetadataSchemaService } from './metadata-schema.service';
import { MetadataValueService } from './metadata-value.service';
import { AuditModule } from '@modules/audit/audit.module';

@Module({
  imports: [
    AuditModule,
    TypeOrmModule.forFeature([MetadataSchemaEntity, FileMetadataValueEntity, FileEntity]),
  ],
  controllers: [MetadataSchemaController, FileMetadataController],
  providers: [MetadataSchemaService, MetadataValueService],
  exports: [MetadataSchemaService, MetadataValueService],
})
export class MetadataSchemaModule {}
