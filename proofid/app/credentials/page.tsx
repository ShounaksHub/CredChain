"use client";

import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { StudentCredentialsSection } from "@/components/dashboard/student-credentials-section";

export default function CredentialsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#08090c] text-zinc-100">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 space-y-6">
        <StudentCredentialsSection />
      </main>
      <Footer />
    </div>
  );
}
