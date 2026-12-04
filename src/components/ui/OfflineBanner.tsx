import { RefreshCw, WifiOff } from 'lucide-react';
import { useSocketStatus } from '../../contexts/SocketContext';

export function OfflineBanner() {
  const { isBrowserOnline, socketStatus } = useSocketStatus();

  if (isBrowserOnline && socketStatus === 'connected') {
    return null;
  }

  if (!isBrowserOnline) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 bg-red-600 px-4 py-2 text-xs font-medium text-white"
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>You are offline. Live task and payment updates will resume when reconnected.</span>
      </div>
    );
  }

  if (socketStatus === 'reconnecting' || socketStatus === 'connecting') {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-xs font-semibold text-[#0A0A0A]"
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
        <span>Syncing live dispatch connection...</span>
      </div>
    );
  }

  return null;
}
