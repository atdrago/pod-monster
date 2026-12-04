// KTD7. The list page asks for one page of 25 entries at a time, and the list
// entries route answers 400 to a body with more pairs. Both read this one
// value, so a full page never gets a 400 answer.
export const LIST_ENTRY_PAGE_SIZE = 25;
