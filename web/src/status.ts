import type { StatusPost } from '@cbb/shared';

/** Color of the tag of a post or of a prompt. */
export const corDoStatus = (status: StatusPost) => (status === 'publicado' ? 'green' : 'default');
