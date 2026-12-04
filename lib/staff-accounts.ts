import { accountToEmail } from "@/lib/auth-account";

const STAFF_PASSWORD = "aa2222";

const STAFF_ACCOUNTS = [] as const;

export type StaffAccount = {
  account: string;
  email: string;
  password: string;
};

export function findStaffAccount(account: string): StaffAccount | null {
  const normalized = account.trim().toLowerCase();
  const match = STAFF_ACCOUNTS.find((item) => item === normalized);

  if (!match) {
    return null;
  }

  return {
    account: match,
    email: accountToEmail(match),
    password: STAFF_PASSWORD,
  };
}

export function listStaffAccounts(): StaffAccount[] {
  return STAFF_ACCOUNTS.map((account) => ({
    account,
    email: accountToEmail(account),
    password: STAFF_PASSWORD,
  }));
}
