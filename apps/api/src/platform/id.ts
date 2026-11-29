import { v7 } from 'uuid';

/** UUIDv7: time-ordered (index friendly) and unguessable enough that ids are never relied on as secrets. */
export const newId = (): string => v7();
