export const USERNAME_TAKEN_MESSAGE = "ეს მომხმარებლის სახელი დაკავებულია. აირჩიე სხვა."

/**
 * A pattern for PostgREST `ilike` that matches the username exactly, ignoring
 * letter case. `%`, `_` and `\` are LIKE wildcards or the escape character,
 * and usernames such as "user_1" use them, so they are escaped.
 */
export function usernameCaseInsensitivePattern(value: string): string {
  return value.trim().replace(/[\\%_]/g, (char) => "\\" + char)
}

/** True when a database error says the username belongs to someone else. */
export function isUsernameTakenError(message?: string | null): boolean {
  if (!message) return false
  return message.includes("profiles_username_key") || message.includes("profiles_username_case_insensitive")
}
