import type {Provider} from './types';
import {buildNativePrompt} from './native-prompt';
import {webPrompt} from './web-task';
import {evolinkPrompt} from './evolink';

// Web adds the attempt ID only after the queue has assigned it.
export function generationEnvelope(provider:Provider|undefined,prompt:string,images:{role:'source'|'identity'}[],ratio:string,attemptId='提交时分配'){
 if(provider==='chatgpt')return webPrompt({id:attemptId,kind:'generate',prompt,ratio});
 if(provider==='evolink')return evolinkPrompt(prompt,images,ratio);
 return buildNativePrompt({kind:'generate',prompt,images,ratio});
}
