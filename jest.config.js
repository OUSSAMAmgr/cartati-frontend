// Jest pour tout le workspace (lib shared et applications) : services, pipes, interceptors, utilitaires.
// Les tests Playwright (e2e/) ne passent pas par Jest.
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-preset-angular',
  setupFilesAfterEnv: ['<rootDir>/setup-jest.ts'],
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/projects'],
  testMatch: ['**/*.spec.ts'],
  moduleNameMapper: {
    '^@cartati/shared$': '<rootDir>/projects/shared/src/public-api.ts',
    '^@cartati/shared/(.*)$': '<rootDir>/projects/shared/$1',
  },
  transform: {
    '^.+\\.(ts|js|mjs|html|svg)$': [
      'jest-preset-angular',
      { tsconfig: '<rootDir>/tsconfig.spec.json', stringifyContentPathRegex: '\\.(html|svg)$' },
    ],
  },
  collectCoverageFrom: ['projects/**/src/**/*.ts', '!projects/**/src/**/*.spec.ts', '!projects/**/public-api.ts'],
  coverageDirectory: 'coverage',
};
