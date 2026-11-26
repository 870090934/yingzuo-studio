// Resolve only the already provisioned, version-matched dependencies for the read-only baseline suites.
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const base=process.env.YZ_X_EXISTING_DEPENDENCIES;
if(!base)throw new Error('Set YZ_X_EXISTING_DEPENDENCIES to an existing matching repository checkout');
const packages=new Set(['tsx','fflate','sharp']);
const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
for(const name of packages){
 const actual=JSON.parse(readFileSync(resolve(base,'node_modules',name,'package.json'),'utf8'));
 if(actual.version!==lock.packages['node_modules/'+name].version)throw new Error('Version mismatch: '+name);
}
const parentURL=pathToFileURL(resolve(base,'package.json')).href;
registerHooks({resolve(specifier,context,nextResolve){
 return nextResolve(specifier,packages.has(specifier)?{...context,parentURL}:context);
}});
