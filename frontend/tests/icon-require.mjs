// Lets tests that require() components load the icon file: Phosphor's CommonJS build cannot load in Node, and ./healthIcons is TypeScript.
import { registerHooks } from 'node:module';
const phosphor = new URL('../../node_modules/@phosphor-icons/react/dist/csr/', import.meta.url), health = new URL('../sections/Home/healthIcons.ts', import.meta.url).href;
const target = name => name === './healthIcons' ? health : name.startsWith('@phosphor-icons/react/') ? new URL(`${name.split('/').at(-1)}.es.js`, phosphor).href : null;
registerHooks({ resolve: (name, context, next) => target(name) ? { url: target(name), shortCircuit: true } : next(name, context) });
