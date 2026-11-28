export type OrderStatus = "Pending" | "In Progress" | "Submitted" | "Completed" | "Cancelled";
export type InvoiceStatus = "Paid" | "Partial" | "Unpaid" | "Overdue";

export interface Client {
  id: string;
  name: string;
  contact?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  city?: string;
  address?: string;
  creditDays?: number;
}

export interface Order {
  id: string;
  no: string;
  date: string;
  clientId: string;
  material: string;
  site?: string;
  qty: number;
  rate: number;
  status: OrderStatus;
  delivery?: string;
  notes?: string;
  /** People assigned to work on this order. */
  team?: string[];
}

export interface Invoice {
  id: string;
  no: string;
  date: string;
  due?: string;
  clientId: string;
  orderId?: string;
  material: string;
  vehicle?: string;
  qty: number;
  rate: number;
  gst: number;
  other: number;
  notes?: string;
}

export interface Payment {
  id: string;
  invoiceId: string;
  date: string;
  amount: number;
  mode: string;
  ref?: string;
  notes?: string;
}

/** A person on our team and what they cost us per hour. */
export interface Staff {
  id: string;
  name: string;
  role: string;
  /** Cost to us per hour. Can be worked out from the monthly cost. */
  rate: number;
  /** Total monthly cost to company: salary, PF/ESI, food, stay. */
  monthly?: number;
  phone?: string;
  active: boolean;
  /** Login for the Team / Project manager screens. The password is kept separately, hashed. */
  email?: string;
  access?: "team" | "manager";
  /** Id of this person's login account (set when the admin gives them a login). */
  authId?: string;
}

/** Hours a person spent on an order. The hourly rate is copied in, so later raises don't change past costs. */
export interface WorkLog {
  id: string;
  orderId: string;
  staffId: string;
  date: string;
  hours: number;
  rate: number;
  notes?: string;
  /** Daily report: what kind of work, and where it stands. */
  task?: string;
  status?: "done" | "progress" | "blocked";
  /** Who entered it: the person on the Team screen, the office, or Auto log hours. */
  by?: "team" | "manager" | "auto";
  /** When it was entered (ISO time). */
  createdAt?: string;
}

/** Any non-labour cost booked against an order, optionally for one person (their hotel, travel…). */
export interface Expense {
  id: string;
  orderId: string;
  staffId?: string;
  date: string;
  category: string;
  amount: number;
  notes?: string;
}

export interface Settings {
  company: string;
  address: string;
  gstin: string;
  phone: string;
  email: string;
  unit: string;
  defaultGst: number;
  creditDays: number;
  invPrefix: string;
  ordPrefix: string;
  nextInv: number;
  nextOrd: number;
  /** Working days in a month, used to turn a monthly cost into an hourly one. */
  workDays: number;
  /** Working hours in a day. */
  workHours: number;
  /** Weekly off day: 0 = Sunday … 6 = Saturday, -1 = none. */
  weeklyOff: number;
}

export interface Db {
  clients: Client[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  staff: Staff[];
  workLogs: WorkLog[];
  expenses: Expense[];
  settings: Settings;
  /** Goes up by one on every save, so two people can't overwrite each other's changes. */
  rev?: number;
}

export const ORDER_STATUSES: OrderStatus[] = ["Pending", "In Progress", "Submitted", "Completed", "Cancelled"];
export const PAYMENT_MODES = ["NEFT", "RTGS", "IMPS", "UPI", "Cheque", "Cash", "DD", "Adjustment / TDS"];
export const STAFF_ROLES = ["Project Manager", "Senior Mining Engineer", "Mining Engineer", "Mining Engineer (Surpac)", "Geologist", "Environmental Engineer", "Surveyor (DGPS / Drone)", "GIS / AutoCAD Draughtsman", "Lab Chemist", "Trainer", "Accounts & Liaison"];
export const REPORT_TASKS = ["Site visit", "DGPS / drone survey", "Geological mapping", "Sampling", "Lab analysis", "Surpac modelling", "Data analysis", "Drawings & plates", "Report preparation", "Govt submission & follow-up", "Client meeting", "Training session", "Review", "Travel"];
export const REPORT_STATUS: Record<NonNullable<WorkLog["status"]>, string> = { done: "Done", progress: "In progress", blocked: "Blocked" };
export const EXPENSE_TYPES = ["Travel (train / flight / bus)", "Hotel / Stay", "Food & daily allowance", "Local conveyance / vehicle hire", "Drone / DGPS equipment hire", "Lab chemicals & consumables", "Printing & binding", "Govt fees & challans", "Software licence", "Other"];

export function blankDb(): Db {
  return {
    clients: [],
    orders: [],
    invoices: [],
    payments: [],
    staff: [],
    workLogs: [],
    expenses: [],
    settings: {
      company: "Mining 360 Service",
      address: "Ugati Corporate Park, Kudasan\nGandhinagar, Gujarat 382421",
      gstin: "",
      phone: "+91 96605 87201",
      email: "DGaur@mining360services.com",
      unit: "Nos",
      defaultGst: 18,
      creditDays: 30,
      invPrefix: "INV-",
      ordPrefix: "ORD-",
      nextInv: 1,
      nextOrd: 1,
      workDays: 26,
      workHours: 8,
      weeklyOff: 0,
    },
  };
}

export function normalizeDb(d: Partial<Db> | null | undefined): Db {
  const b = blankDb();
  if (!d) return b;
  return {
    clients: Array.isArray(d.clients) ? d.clients : [],
    orders: Array.isArray(d.orders) ? d.orders.map((o) => ((o.status as string) === "Dispatched" ? { ...o, status: "Submitted" as const } : o)) : [],
    invoices: Array.isArray(d.invoices) ? d.invoices : [],
    payments: Array.isArray(d.payments) ? d.payments : [],
    staff: Array.isArray(d.staff) ? d.staff : [],
    workLogs: Array.isArray(d.workLogs) ? d.workLogs : [],
    expenses: Array.isArray(d.expenses) ? d.expenses : [],
    rev: typeof d.rev === "number" ? d.rev : 0,
    settings: { ...b.settings, ...(d.settings || {}) },
  };
}
