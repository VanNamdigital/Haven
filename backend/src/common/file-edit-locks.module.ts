import { Module } from '@nestjs/common';
import { FileEditLocksService } from './file-edit-locks.service';

@Module({ providers: [FileEditLocksService], exports: [FileEditLocksService] })
export class FileEditLocksModule {}
