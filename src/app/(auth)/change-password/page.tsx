import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { getCurrentSession } from "@/lib/session";

export const metadata = { title: "Change password" };

export default async function ChangePasswordPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.mustChangePassword) redirect("/dashboard");
  return <ChangePasswordForm fullName={session.instructor.fullName} />;
}
