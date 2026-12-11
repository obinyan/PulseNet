import { AuthShell } from "@/components/AuthShell";
import { ForgotPasswordForm } from "@/components/AuthForms";
export default function ForgotPasswordPage() {
  return <AuthShell variant="login"><ForgotPasswordForm /></AuthShell>;
}
