/** E01 offline replay. Formal evidence accepts only the independently reviewed Git object. */
import {writeFileSync} from 'node:fs';
import {readPackage} from './art-style-e01/contract.mjs';
import {replay} from './art-style-e01/replay.mjs';

const sha='c2b2d5a6208a90cf69677a815eef9eeb4389a8a8';
const review='https://github.com/870090934/yingzuo-studio/pull/18#pullrequestreview-6058525695';
const report=replay(readPackage(sha));
const output={research:sha,review,...report};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(report.summary));
for(const row of report.matrix)if(!row.verification.passed)console.error(row.case,row.step,row.verification.errors.join(' | '));
if(report.summary.passed!==52||report.summary.main!==44||report.summary.modes!==28||report.summary.probes!==8||report.summary.operations.length!==27)process.exitCode=1;
