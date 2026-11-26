import {createRoot} from 'react-dom/client';
import {Studio} from './color-studio/Studio';
import {App} from './App';
import './styles.css';
import './professional-reverse/professional-reverse.css';
import './storyboard.css';
import './color-studio/studio.css';
import './vertical-configurator.css';
import './scene-controls.css';
import './art-style.css';
import './face-morphology.css';
import './global-creative-agent/global-creative-agent.css';
import './portrait-look/portrait-look.css';
import './portrait-look/operations.css';

const root=document.getElementById('root');
if(!root)throw new Error('找不到工作台入口');
const args=new URLSearchParams(location.search);
createRoot(root).render(args.get('tool')==='color-studio'?<Studio sourceId={args.get('source')??undefined} startPhoto={args.has('source')} onClose={()=>window.close()}/>:<App/>);
