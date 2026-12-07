import { Module } from '@nestjs/common';
import { RuleValidatorEngine } from './rule-validator-engine';
import { RulesController } from './rules.controller';

@Module({
  controllers: [RulesController],
  providers: [RuleValidatorEngine],
  exports: [RuleValidatorEngine],
})
export class RulesModule {}
