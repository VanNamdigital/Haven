import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FileEntity, FileVersionEntity } from '@entities/index';
import { FileDerivativeEntity } from '@entities/file-derivative.entity';
import { StorageModule } from '@modules/storage/storage.module';
import { PresetsModule } from '@modules/platform/presets/presets.module';
import { PdfDeliveryService } from './pdf-delivery.service';

@Module({
  imports: [StorageModule, PresetsModule, TypeOrmModule.forFeature([FileEntity, FileVersionEntity, FileDerivativeEntity])],
  providers: [PdfDeliveryService],
  exports: [PdfDeliveryService],
})
export class PdfDeliveryModule {}
