module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  collectCoverageFrom: [
    'src/domain/**/*.ts',
    'src/lib/**/*.ts',
    'src/data/repositories/**/*.ts',
    'src/data/storage.ts',
    'src/features/export/**/*.ts',
    '!**/__tests__/**',
    '!**/*.test.ts',
  ],
  coverageThreshold: {
    global: { statements: 80, branches: 75, functions: 80, lines: 80 },
  },
};
