import { Module } from '@nestjs/common';
import { StorageModule } from '@modules/storage/storage.module';
import { PdfDeliveryModule } from '@platform/delivery/pdf-delivery.module';
import { ComparisonService } from './comparison.service';
@Module({ imports: [StorageModule, PdfDeliveryModule], providers: [ComparisonService], exports: [ComparisonService] })
export class ComparisonModule {}
