// Group entries by exact-match composite key (email + date + taskCode + startTime + endTime).
// Returns only groups with 2+ rows.
const findDuplicateGroups = (entries) => {
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.email || ""}|${entry.date}|${entry.taskCode}|${entry.startTime}|${entry.endTime}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return [...groups.values()].filter((group) => group.length >= 2);
};

// Within each duplicate group, keep the row with the earliest timestamp
// (the original submission) and mark the rest for deletion.
const markRowsToDelete = (group) => {
  const sorted = [...group].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return sorted.slice(1).map((entry) => entry.rowIndex);
};

// rowIndex of the entry kept (earliest timestamp) in a duplicate group.
const keptRowIndex = (group) => {
  const sorted = [...group].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return sorted[0].rowIndex;
};

export { findDuplicateGroups, markRowsToDelete, keptRowIndex };
