import { createContext } from 'react';

/**
 * Set while somebody edits an effect outside the show. The controls then offer nothing
 * that would change the show. `whole` means the effect itself already has a name field.
 */
export const Drafting = createContext<'whole' | 'parts' | null>(null);
