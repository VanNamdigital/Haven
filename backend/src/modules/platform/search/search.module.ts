import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FileEntity } from '@entities/file.entity';
import { SearchService } from './search.service';
import { SearchIndexerService } from './search-indexer.service';
import { SearchController } from './search.controller';

@Module({
  imports: [TypeOrmModule.forFeature([FileEntity])],
  controllers: [SearchController],
  providers: [SearchService, SearchIndexerService],
  exports: [SearchService, SearchIndexerService],
})
export class UniversalSearchModule {}
