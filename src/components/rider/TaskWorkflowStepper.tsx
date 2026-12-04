import { Check } from 'lucide-react';
import type { TaskStatus } from '../../types/rider';
import { getWorkflowSteps } from './taskWorkflowConfig';

interface TaskWorkflowStepperProps {
  operationType: 'PICKUP' | 'DELIVERY';
  currentStatus: TaskStatus;
}

export function TaskWorkflowStepper({
  operationType,
  currentStatus,
}: TaskWorkflowStepperProps) {
  const steps = getWorkflowSteps(operationType);
  const currentIdx = steps.findIndex((s) => s.status === currentStatus);
  const isTerminalFailure = currentStatus === 'CANCELLED' || currentStatus === 'FAILED';

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
          {operationType === 'PICKUP' ? 'Pickup Progress' : 'Delivery Progress'}
        </h2>
        {isTerminalFailure && (
          <span className="text-xs font-semibold text-red-600">
            Task {currentStatus === 'CANCELLED' ? 'Cancelled' : 'Failed'}
          </span>
        )}
      </div>

      <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {steps.map((step, index) => {
          const isCompleted = !isTerminalFailure && currentIdx > index;
          const isCurrent = !isTerminalFailure && currentIdx === index;

          return (
            <li key={step.status} className="flex flex-col items-center text-center">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold ${
                  isCompleted
                    ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFD700]'
                    : isCurrent
                      ? 'border-[#0A0A0A] bg-[#FFD700] text-[#0A0A0A]'
                      : 'border-neutral-300 bg-[#F5F5F5] text-neutral-400'
                }`}
              >
                {isCompleted ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
              </div>
              <span
                className={`mt-1.5 text-[11px] leading-tight ${
                  isCurrent
                    ? 'font-bold text-[#0A0A0A]'
                    : isCompleted
                      ? 'font-medium text-neutral-800'
                      : 'text-neutral-400'
                }`}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
