export type Role = "owner" | "admin" | "member";
export type Action = "ask" | "upload" | "delete_document" | "manage_members" | "grant_owner";

const MATRIX: Record<Action, Role[]> = {
  ask: ["owner", "admin", "member"],
  upload: ["owner", "admin", "member"],
  delete_document: ["owner", "admin"],
  manage_members: ["owner", "admin"],
  grant_owner: ["owner"],
};

export function can(role: Role | undefined | null, action: Action): boolean {
  return !!role && MATRIX[action].includes(role);
}
