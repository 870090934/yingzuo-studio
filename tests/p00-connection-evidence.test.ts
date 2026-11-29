import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ConnectionEvidence} from '../src/ui/EvolinkSettings';
import {probeEvolink} from '../src/shared/evolink';

test('connection evidence distinguishes unknown fields, explicit false, and zero balances',async()=>{
 const render=(status?:Awaited<ReturnType<typeof probeEvolink>>)=>renderToStaticMarkup(createElement(ConnectionEvidence,{status}));
 assert.match(render(),/尚未检查/);
 assert.doesNotMatch(render({connected:false}),/账户余额|密钥/);
 const incomplete=render(await probeEvolink(async()=>({connected:true})));
 assert.match(incomplete,/账户余额：未报告/);
 assert.match(incomplete,/密钥：未报告/);
 const measured=render(await probeEvolink(async()=>({connected:true,balanceCredits:0,balanceUsd:0,reverseKeyConfigured:false})));
 assert.match(measured,/0 积分 · 0 USD/);
 assert.match(measured,/尚未读取/);
 assert.match(render({connected:true,reverseKeyConfigured:true,balanceUsd:1.25}),/1.25 USD/);
});
