// Keep in sync with backend/middleware/validation.middleware.js and backend/migrations/002
export const RELATIONSHIP_STAGES = [
  { value: 'talking', label: 'Talking', hint: 'Getting to know each other' },
  { value: 'dating', label: 'Dating', hint: 'Seeing each other' },
  { value: 'exclusive', label: 'Exclusive', hint: 'Committed, not living together' },
  { value: 'living_together', label: 'Living together', hint: 'Sharing a home' },
  { value: 'engaged', label: 'Engaged', hint: 'Planning to marry' },
  { value: 'married', label: 'Married', hint: 'Or in a civil partnership' },
  { value: 'its_complicated', label: "It's complicated", hint: 'Undefined or on-and-off' },
  { value: 'separated', label: 'On a break', hint: 'Separated or figuring it out' },
] as const;

export const GENDERS = [
  { value: 'female', label: 'Woman' },
  { value: 'male', label: 'Man' },
  { value: 'non_binary', label: 'Non-binary' },
  { value: 'other', label: 'Self-describe' },
  { value: 'prefer_not', label: 'Prefer not to say' },
] as const;

export const RELATIONSHIP_LENGTHS = [
  { value: 'lt_6m', label: '< 6 months' },
  { value: '6m_2y', label: '6 months – 2 years' },
  { value: '2y_5y', label: '2 – 5 years' },
  { value: '5y_10y', label: '5 – 10 years' },
  { value: '10y_plus', label: '10+ years' },
] as const;

export const LIVING_ARRANGEMENTS = [
  { value: 'together', label: 'We live together' },
  { value: 'same_city', label: 'Same city, separate homes' },
  { value: 'long_distance', label: 'Long-distance' },
] as const;

export type RelationshipStage = typeof RELATIONSHIP_STAGES[number]['value'];
export type Gender = typeof GENDERS[number]['value'];
export type RelationshipLength = typeof RELATIONSHIP_LENGTHS[number]['value'];
export type LivingArrangement = typeof LIVING_ARRANGEMENTS[number]['value'];

export const labelFor = (list: readonly { value: string; label: string }[], value?: string | null) =>
  list.find((o) => o.value === value)?.label ?? value ?? '';
