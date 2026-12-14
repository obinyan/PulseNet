import { AuthShell } from "@/components/AuthShell";
import { SignupForm } from "@/components/AuthForms";

// /signup?invite=person@example.com opens the "Join your team" version for invited staff and agents.
export default function SignupPage({ searchParams }: { searchParams: { invite?: string } }) {
  const invite = typeof searchParams.invite === "string" && /^\S+@\S+\.\S+$/.test(searchParams.invite) ? searchParams.invite.trim().toLowerCase().slice(0, 200) : "";
  return <AuthShell variant="signup"><SignupForm invite={invite} /></AuthShell>;
}
