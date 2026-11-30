import { registerRoot } from 'remotion';
import { RemotionRoot } from './root';

// The entry point Remotion bundles: `remotion studio video-composition/index.ts`, and
// the API's render worker (src/social-videos/render-worker.ts).
registerRoot(RemotionRoot);
