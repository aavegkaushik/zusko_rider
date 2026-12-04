import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

interface OtpDigitInputProps {
  value: string;
  onChange: (nextOtp: string) => void;
  disabled?: boolean;
  error?: string | null;
  idPrefix?: string;
}

export function OtpDigitInput({
  value,
  onChange,
  disabled = false,
  error = null,
  idPrefix = 'otp-digit',
}: OtpDigitInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, idx) => value[idx] || '');

  const focusBox = (index: number) => {
    const clamped = Math.max(0, Math.min(5, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  };

  const setDigitAt = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    // Handle multi-digit paste or SMS autofill cleanly
    if (clean.length > 1) {
      const next = [...digits];
      for (let i = 0; i < clean.length && index + i < 6; i += 1) {
        next[index + i] = clean[i];
      }
      onChange(next.join('').slice(0, 6));
      const targetFocus = Math.min(5, index + clean.length);
      focusBox(targetFocus);
      return;
    }

    const next = [...digits];
    next[index] = clean;
    onChange(next.join(''));
    if (index < 5) {
      focusBox(index + 1);
    }
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        onChange(next.join(''));
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        onChange(next.join(''));
        focusBox(index - 1);
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      focusBox(index - 1);
      e.preventDefault();
    } else if (e.key === 'ArrowRight' && index < 5) {
      focusBox(index + 1);
      e.preventDefault();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    focusBox(Math.min(5, pasted.length));
  };

  return (
    <div>
      <div
        role="group"
        aria-label="6-digit email verification code"
        className="grid grid-cols-6 gap-1.5 sm:gap-2.5"
      >
        {digits.map((digit, index) => (
          <input
            key={`${idPrefix}-${index}`}
            id={`${idPrefix}-${index}`}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            aria-label={`OTP digit ${index + 1}`}
            disabled={disabled}
            value={digit}
            onChange={(e) => setDigitAt(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.currentTarget.select()}
            className={`h-12 w-full min-w-0 rounded-xl border text-center text-lg font-extrabold tracking-widest transition-all focus:outline-none sm:h-14 sm:text-xl ${
              error
                ? 'border-red-400 bg-red-50 text-red-900 focus:border-red-600 focus:ring-2 focus:ring-red-200'
                : digit
                  ? 'border-[#0A0A0A] bg-[#FFFDF2] text-[#0A0A0A] focus:border-[#0A0A0A] focus:ring-2 focus:ring-[#FFD700]/70'
                  : 'border-neutral-300 bg-white text-[#0A0A0A] focus:border-[#0A0A0A] focus:ring-2 focus:ring-[#FFD700]/70'
            } disabled:cursor-not-allowed disabled:bg-neutral-100`}
          />
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
