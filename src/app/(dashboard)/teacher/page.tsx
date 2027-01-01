import { Suspense } from "react";
import { ResourceLink } from "@/components/resource-link";
import { TeacherDashboard } from "@/components/teacher/teacher-dashboard";
import { getTeacherDashboardData } from "@/lib/dashboard-data";

export default async function TeacherPage() {
  const { profile, assignments } = await getTeacherDashboardData();

  return (
    <>
      <Suspense fallback={null}><ResourceLink /></Suspense>
      <TeacherDashboard assignments={assignments} teacherId={profile.id} view="overview" />
    </>
  );
}