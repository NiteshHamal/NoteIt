import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    { ignores: ['dist', 'public'] },
    {
        files: ['src/**/*.{ts,tsx}'],
        extends: [js.configs.recommended, ...tseslint.configs.recommended],
        languageOptions: { ecmaVersion: 2022, globals: globals.browser },
        plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
        rules: {
            ...reactHooks.configs.recommended.rules,
            'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
        },
    },
    {
        // Context modules export a provider and its hook together.
        files: ['src/context/**/*.tsx'],
        rules: { 'react-refresh/only-export-components': 'off' },
    },
    {
        // The block editor: plain DOM code. It matches non-breaking spaces and NUL placeholders on purpose.
        files: ['src/editor/**/*.js'],
        extends: [js.configs.recommended],
        languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: globals.browser },
        rules: { 'no-irregular-whitespace': 'off', 'no-control-regex': 'off' },
    },
);
