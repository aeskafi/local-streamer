import type { ElectronBridgeAPI } from '../../electron/types';

export * from '../../electron/types';

declare global {
  interface Window {
    streamerAPI?: ElectronBridgeAPI & {
      getFilePathForDroppedFile?: (file: File) => string;
    };
  }
}
