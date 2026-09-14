export interface RecoveryStepTransition {
  relanceStepIndex: number;
  relanceStepUpdatedAt: Date;
  advanced: boolean;
  completed: boolean;
}

export const resolveRecoveryStepTransition = (
  currentStepIndex: number,
  stepCount: number,
  allowAdvance: boolean,
  now: Date,
): RecoveryStepTransition => {
  if (!allowAdvance) {
    return {
      relanceStepIndex: currentStepIndex,
      relanceStepUpdatedAt: now,
      advanced: false,
      completed: false,
    };
  }

  const completed = currentStepIndex === stepCount - 1;
  return {
    relanceStepIndex: completed ? stepCount : currentStepIndex + 1,
    relanceStepUpdatedAt: now,
    advanced: true,
    completed,
  };
};
