/** Sign-up link for someone invited to a team: they create their login with this email and join that business. */
export function inviteLink(email: string, origin = typeof window === "undefined" ? "" : window.location.origin) {
  return `${origin}/signup?invite=${encodeURIComponent(email)}`;
}
