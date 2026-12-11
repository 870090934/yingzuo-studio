import {createRoot} from 'react-dom/client';
import {ImagePreviewProvider} from '../ImagePreview';
import {NextApp} from './NextApp';

const root = document.getElementById('root');
if (!root) throw new Error('找不到新版工作台挂载节点');

document.title = '映作 · 创作工作台';
createRoot(root).render(
  <ImagePreviewProvider>
    <NextApp />
  </ImagePreviewProvider>,
);
