import { LifeBuoy, LogOut, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../ui/Button';

export function SuspendedScreen() {
  const { rider, suspensionMessage, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F5F5F5] px-4 py-8">
      <main className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <ShieldAlert className="h-8 w-8" aria-hidden="true" />
        </div>

        <h1 className="mt-4 text-center text-xl font-bold text-[#0A0A0A]">
          Account Disabled
        </h1>
        <p className="mt-2 text-center text-sm text-neutral-600 leading-relaxed">
          {suspensionMessage ||
            'Your ZUSKO Rider account is currently suspended or disabled. Operational access has been restricted.'}
        </p>

        {rider?.riderId && (
          <div className="mt-5 rounded-xl bg-[#F5F5F5] px-4 py-3 text-xs text-neutral-700">
            <div className="flex items-center justify-between">
              <span className="text-neutral-500">Rider ID</span>
              <span className="font-mono font-semibold text-[#0A0A0A]">{rider.riderId}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between">
              <span className="text-neutral-500">Status</span>
              <span className="font-semibold text-red-600">{rider.accountStatus}</span>
            </div>
          </div>
        )}

        <div className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-700">
          <div className="flex items-center gap-2 font-semibold text-[#0A0A0A]">
            <LifeBuoy className="h-4 w-4 text-[#0A0A0A]" aria-hidden="true" />
            <span>Need assistance?</span>
          </div>
          <p className="mt-1 text-neutral-600">
            Contact ZUSKO Operations Support or your local hub supervisor to review your rider status.
          </p>
        </div>

        <div className="mt-6">
          <Button
            variant="dark"
            size="lg"
            fullWidth
            isLoading={isLoggingOut}
            onClick={handleLogout}
            leftIcon={<LogOut className="h-4 w-4" />}
          >
            Sign Out
          </Button>
        </div>
      </main>
    </div>
  );
}
