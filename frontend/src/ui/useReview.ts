import { useLayoutEffect, useState, type RefObject } from 'react';
import { createReview, type ReviewScope } from '../state/review';

// Both native dialogs and Studio's edit drawers use role="dialog". Only
// the dialog displaying this draft may be open when planning or applying.
export function useReview(scope: ReviewScope, owner: RefObject<HTMLElement>) {
  const [review] = useState(() =>
    createReview(scope, () => {
      const dialog = owner.current?.closest('dialog[open]');
      if (!dialog?.isConnected) return true;
      return [...document.querySelectorAll('[role="dialog"], dialog[open]')].some((el) => el !== dialog);
    }),
  );
  useLayoutEffect(() => review.discard, [review]);
  return review;
}
