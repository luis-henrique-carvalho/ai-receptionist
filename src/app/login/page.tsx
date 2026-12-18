import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/modules/auth/components/login-form";
import { getStaffSessionContext } from "@/modules/auth/service";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const sessionContext = await getStaffSessionContext(await headers());
  if (sessionContext) {
    redirect("/agenda");
  }

  return <LoginForm />;
}
