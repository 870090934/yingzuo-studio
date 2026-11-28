import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const directory=fileURLToPath(new URL('.',import.meta.url));
const dependencyRoot=process.env.YINGZUO_DEPENDENCIES || 'D:/YingzuoStudio/worktrees/yingzuo-full-experience-fe';
const localRequire=createRequire(resolve(dependencyRoot,'package.json'));
const {build}=localRequire('esbuild');
const react=localRequire.resolve('react');
await build({
  absWorkingDir:directory,
  entryPoints:['workbench.jsx'],
  outfile:'workbench.js',
  bundle:true,
  format:'iife',
  platform:'browser',
  target:['chrome114'],
  jsx:'automatic',
  minify:true,
  define:{'process.env.NODE_ENV':'"production"'},
  alias:{
    'react':react,
    'react/jsx-runtime':localRequire.resolve('react/jsx-runtime'),
    'react-dom/client':localRequire.resolve('react-dom/client'),
  },
});
