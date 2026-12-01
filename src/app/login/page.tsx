import type { Metadata } from "next";
import { githubEnabled, signIn } from "@/auth";
import { AuthForm } from "@/components/AuthForm";
import { loginAction } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  async function github() {
    "use server";
    await signIn("github", { redirectTo: "/app" });
  }
  return <AuthForm mode="login" action={loginAction} githubEnabled={githubEnabled} githubAction={github} />;
}
