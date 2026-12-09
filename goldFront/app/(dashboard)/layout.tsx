import { AppSidebar } from "@/components/layout/sidebar/app-sidebar";
import Header from "@/components/layout/Header";
import { Toaster } from "@/components/ui/sonner";
import { RoleUIProvider } from "@/core/ui/role-ui-context";
import { getCurrentUser } from "@/features/auth/api";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { VacationLock } from "@/features/vacation/components/VacationLock";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  // Vacation lock: a rep on vacation may only open /rep/requests*. Hard loads
  // are redirected here before any page renders; client navigations are
  // handled by <VacationLock />.
  const vacation = user.data.vacation ?? null;
  if (user.data.role === "MEDICAL_REP" && vacation?.onVacation) {
    const pathname = (await headers()).get("x-pathname") ?? "";
    if (!pathname.startsWith("/rep/requests")) redirect("/rep/requests");
  }

  return (
    <RoleUIProvider
      role={user.data.role}
      vacation={vacation}
      user={{
        id: user.data.id,
        name: user.data.name,
        email: user.data.email,
        profileImage: user.data.profileImage,
      }}
    >
      <main
        data-role={user.data.role}
        className="bg-secondary-very-light flex h-dvh min-h-dvh w-full items-stretch overflow-hidden"
      >
        <AppSidebar />
        <section className="flex h-dvh min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Header />
          <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
            <VacationLock />
            {children}
          </main>
        </section>
        <Toaster />
      </main>
    </RoleUIProvider>
  );
}
