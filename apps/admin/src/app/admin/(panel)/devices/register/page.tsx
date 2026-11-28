import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/admin-session";
import { prisma } from "@/lib/prisma";
import { RegisterDeviceForm } from "@/components/admin/RegisterDeviceForm";

export const dynamic = "force-dynamic";

export default async function RegisterDevicePage() {
  await requireAdmin();
  const instructors = await prisma.instructor.findMany({
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, email: true, isActive: true },
  });

  return (
    <div className="space-y-8">
      <Link href="/admin/devices" className="muted inline-flex items-center gap-2 text-sm font-semibold">
        <ArrowLeft size={16} aria-hidden /> Back to device registry
      </Link>
      <header>
        <h1 className="text-3xl font-bold">Register a device</h1>
        <p className="muted mt-2">
          Check the owner's school ID in person before you register. Then enter the details below.
        </p>
      </header>
      <RegisterDeviceForm instructors={instructors} />
    </div>
  );
}
