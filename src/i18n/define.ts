/** Same keys, any wording: a key that is missing in one language is a type error. */
type SameShape<T> = { [K in keyof T]: T[K] extends string ? string : SameShape<T[K]> };

export function defineMessages<const T extends object>(messages: { de: T; en: SameShape<NoInfer<T>> }) {
  return messages;
}
