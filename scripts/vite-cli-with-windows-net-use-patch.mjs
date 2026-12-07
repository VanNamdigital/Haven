import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const childProcess = require('node:child_process');
const originalExec = childProcess.exec;

childProcess.exec = function patchedExec(command, options, callback) {
  let normalizedOptions = options;
  let normalizedCallback = callback;

  if (typeof normalizedOptions === 'function') {
    normalizedCallback = normalizedOptions;
    normalizedOptions = undefined;
  }

  if (process.platform === 'win32' && command.trim().toLowerCase() === 'net use') {
    queueMicrotask(() => {
      normalizedCallback?.(null, '', '');
    });

    return {
      stdin: null,
      stdout: null,
      stderr: null,
      killed: false,
      kill() {
        this.killed = true;
        return true;
      },
      on(_event, _listener) {
        return this;
      },
      once(_event, _listener) {
        return this;
      },
      addListener(_event, _listener) {
        return this;
      },
      removeListener(_event, _listener) {
        return this;
      },
    };
  }

  return originalExec.call(this, command, normalizedOptions, normalizedCallback);
};

// npm may hoist Vite to the root in a clean workspace install.
const frontendRequire = createRequire(new URL('../frontend/package.json', import.meta.url));
const vitePackagePath = frontendRequire.resolve('vite/package.json');
await import(pathToFileURL(path.join(path.dirname(vitePackagePath), 'bin/vite.js')).href);
