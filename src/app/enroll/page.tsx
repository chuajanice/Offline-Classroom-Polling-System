import { EnrollForm } from "@/components/enroll/EnrollForm";

export const metadata = { title: "Enroll device" };

export default function EnrollPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-md rounded-2xl border p-8 shadow-sm">
        <h1 className="text-2xl font-bold">Enroll this device</h1>
        <p className="mt-2 text-sm text-gray-600">
          Enter the one-time code from the administrator. This browser creates its own key, and the key never leaves it.
        </p>
        <div className="mt-6">
          <EnrollForm />
        </div>
      </section>
    </main>
  );
}
