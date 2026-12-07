import { ConflictException, Global, Injectable, Module } from '@nestjs/common';
import { FILE_POLICY_PORT, type FilePolicyPort } from '@platform/ports';
import { PresetEngineResolver } from '../presets/preset-engine-resolver.service';
import { PresetsModule } from '../presets/presets.module';

@Injectable()
export class PresetFilePolicy implements FilePolicyPort {
  constructor(private readonly resolver: PresetEngineResolver) {}
  async assertWritable(file: { id: string; workspaceId: string; stateKey: string | null }) {
    const preset = await this.resolver.resolve(file.workspaceId);
    if (preset.lifecycleStates.find((state) => state.key === file.stateKey)?.readOnly) {
      throw new ConflictException({
        errorCode: 'FILE_STATE_READ_ONLY',
        message: 'Reopen the file through its lifecycle before changing released information.',
      });
    }
  }
}

@Global()
@Module({
  imports: [PresetsModule],
  providers: [{ provide: FILE_POLICY_PORT, useClass: PresetFilePolicy }],
  exports: [FILE_POLICY_PORT],
})
export class FilePolicyModule {}
