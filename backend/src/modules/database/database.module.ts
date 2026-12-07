import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, DataSourceOptions } from 'typeorm';
import { entities } from './entities.registry';
import { MIGRATIONS } from '../../migrations';
import { assertRuntimeDatabaseRole } from './runtime-role.guard';
import { databaseSsl } from '@common/database-ssl';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService): DataSourceOptions => ({
        type: 'postgres',
        url: configService.getOrThrow<string>('app.databaseUrl'),
        ssl: databaseSsl(configService.getOrThrow<string>('app.databaseUrl')),
        entities: entities as DataSourceOptions['entities'],
        migrations: MIGRATIONS,
        migrationsRun: false,
        synchronize: false,
        logging: false,
        extra: {
          max: 25,
          connectionTimeoutMillis: 5000,
          idleTimeoutMillis: 30000,
          statement_timeout: 10000,
        },
        maxQueryExecutionTime: 1000,
      }),
    }),
  ],
})
export class DatabaseModule implements OnModuleInit {
  constructor(private readonly database: DataSource, private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get<string>('app.nodeEnv') === 'production') {
      await assertRuntimeDatabaseRole(this.database);
    }
  }
}
