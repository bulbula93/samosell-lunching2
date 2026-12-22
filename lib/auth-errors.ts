type AuthErrorLike = { name?: string; code?: string; message?: string } | null | undefined

export const WEAK_PASSWORD_MESSAGE =
  "ეს პაროლი ძალიან მარტივია და ადვილად გამოსაცნობი. აირჩიე უფრო გრძელი პაროლი, რომელშიც ასოები და ციფრები ერთადაა."

// Supabase rejects common or leaked passwords with code "weak_password" (HTTP
// 422) and an English message. Only the explanation is translated here; the
// password rules themselves stay with Supabase Auth.
export function isWeakPasswordError(error: AuthErrorLike) {
  if (!error) return false
  if (error.code?.toLowerCase() === "weak_password") return true
  if (error.name === "AuthWeakPasswordError") return true
  const message = error.message?.toLowerCase() ?? ""
  return message.includes("weak") && message.includes("password")
}
