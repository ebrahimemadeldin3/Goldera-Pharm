import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getDoctorsAction } from "@/features/doctors/api";
import { getProductsAction } from "@/features/products/api";
import { getMonthlyMarketingDoctorsAction } from "@/features/requests/api";
import { PageContainer } from "@/components/layout/page-container";
import { getCurrentUser } from "@/features/auth/api";
import { getMyRequestsAction } from "@/features/requests/api";
import { ReturnFromVacationPanel } from "@/features/vacation/components/ReturnFromVacationPanel";
import CreateRequestWizard from "@/features/requests/components/CreateRequestWizard";

export const dynamic = "force-dynamic";

export default async function Page() {
  // A rep on vacation can only send the return request.
  const me = await getCurrentUser();
  const vacation = me?.data.vacation;
  if (vacation?.onVacation) {
    const mine = await getMyRequestsAction(1, 1000);
    const returnRequests = (mine.success ? (mine.data ?? []) : [])
      .filter(
        (r) =>
          r.type === "RETURN_FROM_VACATION" &&
          r.leaveRequestId === vacation.leaveRequestId,
      )
      .sort((a, b) => b.submittedDate.localeCompare(a.submittedDate));
    return (
      <PageContainer className="flex flex-col gap-6">
        <div className="flex items-center gap-2">
          <Link
            href="/rep/requests"
            className="border-[#E5E8EF] text-[#344054] hover:bg-[#F9FAFB] inline-flex h-9 items-center gap-2 rounded-[10px] border bg-white px-3 text-xs font-semibold transition-colors"
          >
            <ArrowLeft size={15} />
            <span>Back to Requests</span>
          </Link>
        </div>
        <ReturnFromVacationPanel
          vacation={vacation}
          returnRequests={returnRequests}
        />
      </PageContainer>
    );
  }

  const [doctorsResult, productsResult, monthlyMarketingDoctors] = await Promise.all([
    getDoctorsAction(),
    getProductsAction(),
    getMonthlyMarketingDoctorsAction(),
  ]);

  const doctors = doctorsResult.success ? (doctorsResult.data ?? []) : [];
  const products = productsResult.success ? (productsResult.data ?? []) : [];

  return (
    <PageContainer className="flex flex-col gap-6">
      <div className="flex items-center gap-2">
        <Link
          href="/rep/requests"
          className="border-[#E5E8EF] text-[#344054] hover:bg-[#F9FAFB] inline-flex h-9 items-center gap-2 rounded-[10px] border bg-white px-3 text-xs font-semibold transition-colors"
        >
          <ArrowLeft size={15} />
          <span>Back to Requests</span>
        </Link>
      </div>

      <CreateRequestWizard
        doctors={doctors}
        products={products}
        monthlyMarketingDoctors={monthlyMarketingDoctors.data}
        monthlyMarketingDoctorsUnavailable={!monthlyMarketingDoctors.success}
      />
    </PageContainer>
  );
}
