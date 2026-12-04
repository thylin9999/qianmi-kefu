const STAFF_EMAIL_DOMAIN = "staff.local";

export function accountToEmail(account: string): string {
  const trimmed = account.trim().toLowerCase();

  if (trimmed.includes("@")) {
    return trimmed;
  }

  return `${trimmed}@${STAFF_EMAIL_DOMAIN}`;
}

export function emailToAccount(email: string): string {
  const normalized = email.trim().toLowerCase();
  const suffix = `@${STAFF_EMAIL_DOMAIN}`;

  if (normalized.endsWith(suffix)) {
    return normalized.slice(0, -suffix.length);
  }

  return normalized;
}
