import type { SessionStaff } from "../src/lib/types";

export function staff(role: SessionStaff["role"], name: string = role): SessionStaff {
  return {
    id: `staff_${role}`,
    name,
    role,
    whatsapp: null,
    active: true,
    previewRole: null,
    effectiveRole: role,
  };
}
