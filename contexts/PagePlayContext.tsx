import { createContext } from 'react';

import type { PagePlayControl } from 'utils/pagePlayControl';

/**
 * The state of the Play button of a list page or an album page (KTD26). The
 * list of the page owns the rows, the marks, and the press, so it provides the
 * value around the header of the page. The show page builds the header, so a
 * prop of the list cannot reach the button. A page with no such list has no
 * provider, and its value is `undefined`.
 */
export const PagePlayContext = createContext<PagePlayControl | undefined>(
  undefined,
);
