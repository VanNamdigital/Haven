import { ConflictException, Global, Injectable, Module, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { wipVisibilityCondition } from './wip-visibility';
import { FILE_POLICY_PORT, type FilePolicyPort } from '@platform/ports';
import { PresetEngineResolver } from '../presets/preset-engine-resolver.service';
import { PresetsModule } from '../presets/presets.module';

@Injectable()
export class PresetFilePolicy implements FilePolicyPort {
  constructor(private readonly resolver: PresetEngineResolver, @Optional() private readonly db?: DataSource) {}
  visibilityCondition(fileAlias: string, actorParameter: string) { return wipVisibilityCondition(fileAlias, actorParameter); }
  async canAccess(fileId: string, workspaceId: string, actorId?: string): Promise<boolean> {
    if (!this.db) return false;
    const rows = await this.db.query(`SELECT 1 FROM files policy_file WHERE policy_file.id=$1 AND policy_file.workspace_id=$2 AND ${wipVisibilityCondition('policy_file', '$3')}`, [fileId, workspaceId, actorId ?? null]);
    return rows.length > 0;
  }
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
