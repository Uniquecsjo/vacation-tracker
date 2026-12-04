export const OFFICES = ["houston", "dallas"] as const;
export type Office = (typeof OFFICES)[number];

export function isOffice(value: string): value is Office {
  return value === "houston" || value === "dallas";
}

export const OFFICE_LABEL: Record<Office, string> = {
  houston: "Houston",
  dallas: "Dallas",
};

export type YearBasis = "Anniversary" | "Calendar";

export type ParsedEmployee = {
  name: string;
  displayName: string;
  sortLast: string;
  sortFirst: string;
  sortKey: string;
  slug: string;
  hireDateDisplay: string;
  yearBasis: YearBasis;
  yearDisplay: string;
  allowance: number | null;
  used: number | null;
  remaining: number | null;
};

export type ParsedLog = {
  employeeName: string;
  dateMissedDisplay: string;
  payDateDisplay: string;
  countsInCurrent: boolean;
  sortKey: string;
};

export type ParsedOffice = {
  employees: ParsedEmployee[];
  logs: ParsedLog[];
};

export type User = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "manager";
  houston: boolean;
  dallas: boolean;
  disabled: boolean;
};

export type EmployeeRecord = {
  id: string;
  office: Office;
  slug: string;
  name: string;
  displayName: string;
  hireDateDisplay: string;
  yearBasis: string;
  yearDisplay: string;
  allowance: number | null;
  used: number | null;
  remaining: number | null;
};

export type LogRecord = {
  dateMissedDisplay: string;
  payDateDisplay: string;
  countsInCurrent: number;
  sortKey: string;
};

export type DayRow = {
  dateMissed: string;
  payDate: string;
  sortKey: string;
};

export class WorkbookError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkbookError";
  }
}
