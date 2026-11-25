import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanPrefs} from '../src/background/backup';
import {preferencesWithDefaults} from '../src/background/preferences';
import {chatUrl,conversationUrl,normalizeProjectUrl,normalizeConversationUrl,projectId} from '../src/shared/web-task';
const entry='https://chatgpt.com/g/g-p-cb691f9363d5723809da02f68cf78781/project';
const chat='https://chatgpt.com/g/g-p-cb691f9363d5723809da02f68cf78781-ying-zuo/c/dd82566f-5722-cd7f-4e76-10826fe73de0';
test('project addresses accept the supplied public routes and refuse unrelated targets or credentials',()=>{
 assert.equal(normalizeProjectUrl(entry),entry);assert.equal(projectId(chat),projectId(entry));assert.equal(conversationUrl(chat,entry),chat);assert.ok(chatUrl(entry));assert.ok(chatUrl(chat));
 for(const bad of [chat,'https://example.test/project',entry.replace('https:','http:'),entry+'?token=secret',entry.replace('https://','https://user:secret@'),'https://chatgpt.com/g/custom-gpt/project'])assert.throws(()=>normalizeProjectUrl(bad),/项目/);
 assert.equal(conversationUrl('https://chatgpt.com/c/other',entry),undefined);assert.equal(chatUrl('https://user:secret@chatgpt.com/c/other'),false);
});
test('project preference survives sanitization and a saved blank overrides this computer default',()=>{
 assert.equal(cleanPrefs({chatgptProjectUrl:entry}).chatgptProjectUrl,entry);
 assert.equal(preferencesWithDefaults({maintenance:true},entry).chatgptProjectUrl,entry);
 assert.equal(preferencesWithDefaults({chatgptProjectUrl:''},entry).chatgptProjectUrl,'');
 assert.throws(()=>cleanPrefs({chatgptProjectUrl:chat}),/项目首页/);
});

test('an explicitly selected conversation is validated, persisted and can override the local default',()=>{
 assert.equal(normalizeConversationUrl(chat,entry),chat);
 assert.equal(cleanPrefs({chatgptProjectUrl:entry,chatgptConversationUrl:chat}).chatgptConversationUrl,chat);
 assert.equal(preferencesWithDefaults({maintenance:true},entry,chat).chatgptConversationUrl,chat);
 assert.equal(preferencesWithDefaults({chatgptConversationUrl:''},entry,chat).chatgptConversationUrl,'');
 for(const bad of [entry,'https://example.test/c/one',chat+'?token=private',chat+'#other',chat.replace('https://','https://user:pass@'),'https://chatgpt.com/c/other'])assert.throws(()=>normalizeConversationUrl(bad,entry),/对话/);
 assert.throws(()=>cleanPrefs({chatgptProjectUrl:entry,chatgptConversationUrl:'https://chatgpt.com/c/other'}),/对话/);
 // Switching projects must not silently adopt the old machine-default conversation.
 assert.equal(preferencesWithDefaults({chatgptProjectUrl:''},entry,chat).chatgptConversationUrl,'');
});
