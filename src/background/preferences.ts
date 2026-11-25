import type {Preferences} from '../shared/types';
import {cleanPrefs} from './backup';
import {normalizeProjectUrl,sameChatPage} from '../shared/web-task';
import {DEFAULT_EVOLINK,evolinkOptions} from '../shared/evolink';
declare const __CHATGPT_PROJECT_URL__:string;
declare const __CHATGPT_CONVERSATION_URL__:string;
const localProject=typeof __CHATGPT_PROJECT_URL__==='undefined'?'':__CHATGPT_PROJECT_URL__;
const localConversation=typeof __CHATGPT_CONVERSATION_URL__==='undefined'?'':__CHATGPT_CONVERSATION_URL__;
/** Only a public project address is bundled locally. Saved preferences always take precedence. */
export function preferencesWithDefaults(saved:Partial<Preferences>|undefined,defaultProject=localProject,defaultConversation=localConversation):Preferences{
 const project=normalizeProjectUrl(saved?.chatgptProjectUrl??defaultProject);
 const sameProject=project===defaultProject||sameChatPage(project,defaultProject);
 return cleanPrefs({chatgptProjectUrl:project,chatgptConversationUrl:sameProject?defaultConversation:'',...saved});
}
/** Apply the user's requested default once; later explicit selections and frozen jobs are untouched. */
export async function applyRequestedEvolinkDefault(storage:Pick<chrome.storage.StorageArea,'get'|'set'>):Promise<void>{
 const data=await storage.get(['prefs','evolinkDefaultSeedream55Applied']);
 if(data.evolinkDefaultSeedream55Applied===true)return;
 const saved=data.prefs as Partial<Preferences>|undefined;
 await storage.set({
  prefs:{...saved,evolink:{...DEFAULT_EVOLINK}},
  evolinkDefaultSeedream55Backup:{at:Date.now(),options:saved?.evolink?evolinkOptions(saved.evolink):null},
  evolinkDefaultSeedream55Applied:true,
 });
}
