export const API_SCOPES = ["erp:read", "erp:write", "exam:read", "exam:write", "proctoring:webhook", "payment:webhook", "turnitin:webhook", "reports:read"] as const;
export const ALL_ROLES = ["super_admin", "admin", "faculty", "mentor", "evaluator", "proctor", "student", "applicant"] as const;
export const STAFF_ROLES = ["admin", "faculty", "mentor", "evaluator", "proctor"] as const;
