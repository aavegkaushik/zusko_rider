import { z } from 'zod';

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters (12+ recommended)')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Include at least one uppercase letter')
  .regex(/[a-z]/, 'Include at least one lowercase letter')
  .regex(/\d/, 'Include at least one number');

export function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  checks: {
    minLength: boolean;
    recommendedLength: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    symbol: boolean;
  };
} {
  const val = password || '';
  const checks = {
    minLength: val.length >= 8,
    recommendedLength: val.length >= 12,
    uppercase: /[A-Z]/.test(val),
    lowercase: /[a-z]/.test(val),
    number: /\d/.test(val),
    symbol: /[^A-Za-z0-9]/.test(val),
  };

  let points = 0;
  if (checks.minLength) points += 1;
  if (checks.uppercase && checks.lowercase) points += 1;
  if (checks.number) points += 1;
  if (checks.recommendedLength && checks.symbol) points += 1;
  else if (checks.recommendedLength || checks.symbol) points = Math.min(4, points + 1);

  if (!val) {
    return { score: 0, label: 'Too weak', checks };
  }
  const score = Math.min(4, Math.max(1, points)) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, 'Weak' | 'Fair' | 'Good' | 'Strong'> = {
    1: 'Weak',
    2: 'Fair',
    3: 'Good',
    4: 'Strong',
  };

  return { score, label: labels[score], checks };
}

export const otpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the exact 6-digit numeric OTP'),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Registered email is required')
    .email('Enter a valid registered email address'),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const activationIdentifySchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Enter your Rider ID (e.g. ZRK10001) or registered email'),
});

export type ActivationIdentifyValues = z.infer<typeof activationIdentifySchema>;

export const activationPasswordSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ActivationPasswordValues = z.infer<typeof activationPasswordSchema>;

export const forgotPasswordSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, 'Registered email is required')
    .email('Enter your registered email address'),
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().optional(),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;

export const supportTicketSchema = z.object({
  category: z.enum([
    'ORDER_ISSUE',
    'PAYMENT_QR',
    'SHIFT_SLOT',
    'CUSTOMER_UNREACHABLE',
    'APP_TECHNICAL',
    'OTHER',
  ]),
  orderId: z.string().trim().max(64).optional(),
  subject: z.string().trim().min(4, 'Subject must be at least 4 characters').max(120),
  message: z.string().trim().min(10, 'Describe the issue in at least 10 characters').max(1000),
});

export type SupportTicketFormValues = z.infer<typeof supportTicketSchema>;
