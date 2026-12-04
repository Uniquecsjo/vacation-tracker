const SUFFIXES = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v"]);

export function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function slugify(name: string): string {
  const slug = fold(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "employee";
}

export function splitName(fullName: string): {
  displayName: string;
  sortLast: string;
  sortFirst: string;
  sortKey: string;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const suffixes: string[] = [];
  while (parts.length > 1 && SUFFIXES.has(parts[parts.length - 1].toLowerCase().replace(/,/g, ""))) {
    suffixes.unshift(parts.pop() as string);
  }
  const last = parts.pop() ?? fullName.trim();
  const first = parts.join(" ");
  const suffix = suffixes.join(" ");
  const given = [first, suffix].filter(Boolean).join(" ");
  const displayName = given ? `${last}, ${given}` : last;
  const sortLast = last;
  const sortFirst = given;
  return {
    displayName,
    sortLast,
    sortFirst,
    sortKey: `${fold(sortLast)}\t${fold(sortFirst)}`,
  };
}
