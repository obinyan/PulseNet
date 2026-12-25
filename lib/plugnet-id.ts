// Where people manage their PlugNet ID (name, businesses, connected products, security).
// Set NEXT_PUBLIC_ACCOUNTS_URL to the PlugNet ID site's address until its own domain is live.
export const ACCOUNTS_URL = (process.env.NEXT_PUBLIC_ACCOUNTS_URL || "https://accounts.plugnetwebenterprise.com.ng").replace(/\/$/, "");
