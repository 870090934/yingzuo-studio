import assert from 'node:assert/strict';
import test from 'node:test';
import {DEFAULT_TEMPLATES} from '../src/shared/defaults';
import {textRecipeExport} from '../src/shared/text-recipe-export';

test('文字配方导出保留正文和版本，排除归档项和工作台图片及通道字段',()=>{
  const first={...DEFAULT_TEMPLATES[0],id:'custom-test',version:7,name:'测试文字方案',
    instruction:'窗口侧光',coverAssetId:'local-cover',preparationRoutes:{},provider:'local-account'};
  const archive=textRecipeExport([first,{...DEFAULT_TEMPLATES[0],deletedAt:1}]);
  assert.equal(archive.templates.length,1);
  assert.equal(archive.templates[0].instruction,'窗口侧光');
  assert.equal(archive.templates[0].version,7);
  assert.ok(!/coverAssetId|preparationRoutes|provider/.test(JSON.stringify(archive)));
});
