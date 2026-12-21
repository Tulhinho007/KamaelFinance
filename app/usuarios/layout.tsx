import React from "react";
import { redirect } from "next/navigation";
import { getCurrentUserAction } from "@/lib/auth-actions";

export default async function UsuariosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUserAction();

  if (!user) {
    redirect("/login");
  }

  if (user.role !== "MASTER") {
    redirect("/");
  }

  return <>{children}</>;
}
