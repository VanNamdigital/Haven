module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  moduleNameMapper: {
    '^@common/(.*)$': '<rootDir>/src/common/$1',
    '^@config/(.*)$': '<rootDir>/src/config/$1',
    '^@entities/(.*)$': '<rootDir>/src/entities/$1',
    '^@modules/(.*)$': '<rootDir>/src/modules/$1',
    '^@platform/(.*)$': '<rootDir>/src/platform/$1',
  },
  testEnvironment: 'node',
  collectCoverage: true,
  collectCoverageFrom: [
    'src/common/dto/**/*.ts',
    'src/config/env.validation.ts',
    'src/modules/files/upload-antivirus-policy.ts',
    'src/modules/files/file-capabilities.ts',
    'src/modules/reports/reports-csv.ts',
    '!src/**/*.spec.ts',
    '!src/**/*.module.ts',
    '!src/**/index.ts',
  ],
  coverageThreshold: {
    global: {
      lines: 30,
      branches: 20,
      functions: 30,
      statements: 30,
    },
  },
};
