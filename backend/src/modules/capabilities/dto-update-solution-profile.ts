import { IsIn } from 'class-validator';
import { SOLUTION_PROFILE_KEYS, type SolutionProfileKey } from '@common/contracts/capability';

export class UpdateSolutionProfileDto {
  @IsIn(SOLUTION_PROFILE_KEYS)
  solutionProfile!: SolutionProfileKey;
}
