import type {ExperienceShellProps,ExperienceTheme} from './experience';

const prefix='yingzuo.experience.display.v1.';

function readPreference(key:string){
 try{return JSON.parse(localStorage.getItem(prefix+key)??'null');}
 catch{return undefined;}
}

export function readDisplayTheme():ExperienceTheme{
 const value=readPreference('theme');
 return value==='dark'||value==='light'?value:'system';
}

export function readGenerationShortcut(){
 const value=readPreference('generationShortcut');
 return value==='KeyG'||value==='KeyJ'?value as 'KeyG'|'KeyJ':'off' as const;
}

export function saveDisplayPreference(key:string,value:unknown){
 try{localStorage.setItem(prefix+key,JSON.stringify(value));}
 catch{/* Display choices still apply in memory when storage is unavailable. */}
}

export const experienceLayoutPreferences:NonNullable<ExperienceShellProps['layoutPreferences']>={
 read:scope=>readPreference('layout.'+scope),
 save:(scope,layout)=>saveDisplayPreference('layout.'+scope,layout),
};
