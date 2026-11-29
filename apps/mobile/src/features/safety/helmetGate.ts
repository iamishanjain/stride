import { ActivityTypeConfig } from '../tracking/config/activityTypes';
import { HELMET_CHECK_ENFORCED } from './helmetConfig';
import { HelmetVerdict } from './helmetVerdict';

/** Does starting this activity type require a helmet selfie? Data-driven: the type's `safety.helmetCheck`. */
export function requiresHelmetCheck(type: Pick<ActivityTypeConfig, 'safety'>, enforced: boolean = HELMET_CHECK_ENFORCED): boolean {
  return enforced && type.safety.helmetCheck;
}

export type CheckFailure = 'camera-denied' | 'model-unavailable' | 'failed';
export type GateOutcome =
  | { kind: 'allow'; title: string; message: string }
  | { kind: 'block'; reason: 'no-helmet' | 'unclear' | CheckFailure; title: string; message: string; canRetry: boolean };

/**
 * What the gate does with a result. Only a confident "helmet" lets the ride start. Everything else, including an error,
 * keeps the Start button locked and tells the rider why, so a broken check can never quietly wave someone through.
 */
export function decideGate(result: { verdict: HelmetVerdict } | { failure: CheckFailure }): GateOutcome {
  if ('failure' in result) {
    const copy: Record<CheckFailure, { title: string; message: string; canRetry: boolean }> = {
      'camera-denied': { title: 'Camera access is needed', message: 'Stride checks for a helmet with a quick selfie before every ride. Allow camera access to continue.', canRetry: true },
      'model-unavailable': { title: 'Helmet check is not set up', message: 'This build does not have the helmet-detection model yet, so rides cannot start.', canRetry: false },
      failed: { title: 'The check did not work', message: 'Something went wrong while checking the photo. Try again.', canRetry: true },
    };
    return { kind: 'block', reason: result.failure, ...copy[result.failure] };
  }
  switch (result.verdict.status) {
    case 'helmet':
      return { kind: 'allow', title: 'Helmet on', message: 'Looks good. Ride safe.' };
    case 'no-helmet':
      return { kind: 'block', reason: 'no-helmet', title: 'Put your helmet on', message: 'No helmet detected. Put it on and fasten it, then take another selfie. Stride will not start a ride without one.', canRetry: true };
    default:
      return { kind: 'block', reason: 'unclear', title: "We couldn't see you clearly", message: 'Face the camera in good light with your helmet on and your whole head in the frame, then try again.', canRetry: true };
  }
}
