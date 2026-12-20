import fs from 'fs'
import { Config } from 'jest';
import path from 'path'

// TAX-3.7: misma copia de exact-cart-totals que npm-pkg-hook (16.x). npm la anida solo si la
// versión de nivel superior difiere; si la deduplica, ambas son la misma copia.
const nestedCartTotals = path.resolve(__dirname, 'node_modules/npm-pkg-hook/node_modules/exact-cart-totals/dist/index.cjs')
const cartTotals = fs.existsSync(nestedCartTotals)
  ? nestedCartTotals
  : path.resolve(__dirname, 'node_modules/exact-cart-totals/dist/index.cjs')

const config: Config = {
  preset: 'ts-jest/presets/js-with-ts-esm',
  testEnvironment: 'jsdom',

  testMatch: [
    '<rootDir>/src/**/*.(test|spec).ts',
    '<rootDir>/src/**/*.(test|spec).tsx',
    '<rootDir>/apollo/**/*.(test|spec).ts'
  ],

  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^exact-cart-totals$': cartTotals,
    '\\.(css|scss|sass)$': 'identity-obj-proxy',
    '^swiper/css.*$': 'identity-obj-proxy',
    '^gridstackcore/styles$': 'identity-obj-proxy',

    // 👇 assets
    '\\.(jpg|jpeg|png|gif|webp|svg)$': '<rootDir>/__mocks__/fileMock.js',

    // 👇 FORZAR next/* A LA COPIA DEL ADMIN
    // pkg-components vive fuera de este proyecto y hace `import 'next/link'`.
    // Al resolverse desde pkg-components, Jest no encuentra `next` (solo está
    // instalado aquí). Mapear a este node_modules evita el fallo
    // "Cannot find module 'next/link'".
    '^next/link$': path.resolve(__dirname, 'node_modules/next/link.js'),
    '^next/navigation$': path.resolve(__dirname, 'node_modules/next/navigation.js'),
    '^next/image$': path.resolve(__dirname, 'node_modules/next/image.js'),
    '^next/router$': path.resolve(__dirname, 'node_modules/next/router.js'),

    // 👇 FORZAR UNA SOLA COPIA DE REACT (incluyendo jsx-runtime y jsx-dev-runtime)
    '^react$': path.resolve(__dirname, 'node_modules/react'),
    '^react/jsx-runtime$': path.resolve(__dirname, 'node_modules/react/jsx-runtime'),
    '^react/jsx-dev-runtime$': path.resolve(__dirname, 'node_modules/react/jsx-dev-runtime'),
    '^react-dom$': path.resolve(__dirname, 'node_modules/react-dom'),
    '^react-dom/(.*)$': path.resolve(__dirname, 'node_modules/react-dom/$1'),

    // 👇 MOCKS de swiper
    '^swiper$': '<rootDir>/__mocks__/swiper/swiper.js',
    '^swiper/react$': '<rootDir>/__mocks__/swiper/react.js',
    '^swiper/modules$': '<rootDir>/__mocks__/swiper/modules.js',

    // 👇 MOCK de gridstack
    '^gridstack$': '<rootDir>/__mocks__/gridstack.js',
    '^gridstackcore$': '<rootDir>/__mocks__/gridstackcore.js',

    '^npm-pkg-hook(.*)$': '<rootDir>/__mocks__/npm-pkg-hook-mock.js',
  },

  transformIgnorePatterns: [
    '/node_modules/(?!(pkg-components|npm-pkg-hook)/)',
  ],

  transform: {
    '^.+\\.(ts|tsx)$': [
      'ts-jest',
      {
        useESM: true,
        tsconfig: {
          jsx: 'react-jsx',
        },
      },
    ],
  },

  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  extensionsToTreatAsEsm: ['.ts', '.tsx'],
  clearMocks: true,
  verbose: true,
};

export default config;
