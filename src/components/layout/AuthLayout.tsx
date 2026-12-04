import type { ReactNode } from 'react';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#F5F5F5] px-4 py-8 sm:px-6">
      <div className="mx-auto w-full max-w-md my-auto">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0A0A0A] shadow-sm">
            <span className="text-xl font-black tracking-tight text-[#FFD700]">Z</span>
          </div>
          <div>
            <p className="text-base font-extrabold tracking-tight text-[#0A0A0A]">
              ZUSKO <span className="rounded bg-[#FFD700] px-1.5 py-0.5 text-xs">RIDER</span>
            </p>
            <p className="text-xs text-neutral-500">Delivery & Pickup Partner Portal</p>
          </div>
        </div>

        <main className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-7">
          <h1 className="text-xl font-bold tracking-tight text-[#0A0A0A]">{title}</h1>
          <p className="mt-1 text-sm text-neutral-600">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </main>
      </div>

      <footer className="mt-8 text-center text-xs text-neutral-500">
        ZUSKO Rider Operations &middot; rider.zusko.in
      </footer>
    </div>
  );
}
