import type { Metadata } from "next";
import { githubEnabled, signIn } from "@/auth";
import { AuthForm } from "@/components/AuthForm";
import { signUpAction } from "../actions";

export const metadata: Metadata = { title: "Create a workspace" };

export default function SignupPage() {
  async function github() {
    "use server";
    await signIn("github", { redirectTo: "/app" });
  }
  return <AuthForm mode="signup" action={signUpAction} githubEnabled={githubEnabled} githubAction={github} />;
}
