import { Suspense } from "react";
import { ResourceLink } from "@/components/resource-link";
import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { getAdminDashboardData } from "@/lib/dashboard-data";

export default async function AdminPage() {
  const data = await getAdminDashboardData();

  return (
    <>
      <Suspense fallback={null}><ResourceLink /></Suspense>
      <AdminDashboard view="overview" {...data} />
    </>
  );
}