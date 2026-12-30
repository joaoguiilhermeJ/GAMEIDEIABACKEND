module.exports = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: {
          module: 'CommonJS',
          moduleResolution: 'Node10',
          isolatedModules: true,
        },
      },
    ],
  },
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  testMatch: ['**/*.unit.spec.ts', '**/*.e2e.spec.ts'],
  collectCoverageFrom: [
    'src/config/**/*.ts',
    'src/modules/auth/*.service.ts',
    'src/modules/auth/*.guard.ts',
    'src/modules/developers/*.service.ts',
    'src/modules/avatars/*.service.ts',
    'src/modules/follows/*.service.ts',
    'src/modules/games/*.service.ts',
    'src/modules/posts/*.service.ts',
    'src/modules/interactions/*.service.ts',
    'src/modules/interactions/*.guard.ts',
    'src/modules/games/rawg.{client,resolver}.ts',
    'src/modules/health/*.controller.ts',
    'src/infrastructure/storage/*.ts',
  ],
  coverageReporters: ['text', 'lcov'],
};
