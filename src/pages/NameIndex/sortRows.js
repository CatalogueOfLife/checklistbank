// Sorting of the names index tabs, done in the browser as the services return
// records in no particular order.

const isEmpty = (v) => v == null || v === "";

// Case insensitive, empty values last.
export const compareValues = (a, b) => {
  if (isEmpty(a)) return isEmpty(b) ? 0 : 1;
  if (isEmpty(b)) return -1;
  return String(a).localeCompare(String(b), undefined, {
    sensitivity: "base",
    numeric: true,
  });
};

// An antd column sorter on the value valueOf gives for a row.
export const sorterOf = (valueOf) => (a, b) =>
  compareValues(valueOf(a), valueOf(b));

// A sorted copy of rows, by the first value, then the second and so on.
export const sortRows = (rows, valueFns) =>
  [...rows].sort((a, b) => {
    for (const fn of valueFns) {
      const c = compareValues(fn(a), fn(b));
      if (c !== 0) return c;
    }
    return 0;
  });

// Datasets sort by the label the Dataset column shows first: alias, else title.
export const datasetSortValue = (r) => r.dataset?.alias || r.dataset?.title;
