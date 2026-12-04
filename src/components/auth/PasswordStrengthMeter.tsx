import { Check } from 'lucide-react';
import { evaluatePasswordStrength } from '../../utils/validation';

interface PasswordStrengthMeterProps {
  password: string;
}

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  const { score, label, checks } = evaluatePasswordStrength(password);

  const segmentColors: Record<number, string> = {
    1: 'bg-red-500',
    2: 'bg-amber-500',
    3: 'bg-blue-600',
    4: 'bg-emerald-600',
  };

  const badgeColors: Record<number, string> = {
    0: 'text-neutral-500',
    1: 'text-red-600',
    2: 'text-amber-700',
    3: 'text-blue-700',
    4: 'text-emerald-700',
  };

  const criteria = [
    { ok: checks.minLength, text: 'At least 8 characters' },
    { ok: checks.recommendedLength, text: '12+ characters (recommended)' },
    { ok: checks.uppercase && checks.lowercase, text: 'Uppercase & lowercase letters' },
    { ok: checks.number, text: 'At least one number' },
    { ok: checks.symbol, text: 'Special character (!@#$)' },
  ];

  return (
    <div className="mt-2.5 rounded-xl border border-neutral-200 bg-[#F5F5F5]/80 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-neutral-600">Password strength</span>
        <span className={`font-bold ${badgeColors[score]}`}>{label}</span>
      </div>

      <div className="mt-1.5 grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1.5 rounded-full transition-colors ${
              score >= step ? segmentColors[score] : 'bg-neutral-300'
            }`}
          />
        ))}
      </div>

      <ul className="mt-2.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
        {criteria.map((item) => (
          <li
            key={item.text}
            className={`flex items-center gap-1.5 text-[11px] ${
              item.ok ? 'font-medium text-emerald-700' : 'text-neutral-500'
            }`}
          >
            <Check
              className={`h-3.5 w-3.5 shrink-0 ${
                item.ok ? 'text-emerald-600' : 'text-neutral-400'
              }`}
              aria-hidden="true"
            />
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
